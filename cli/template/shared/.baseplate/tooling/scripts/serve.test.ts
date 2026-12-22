import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { pathToFileURL } from "node:url";

const SERVE = pathToFileURL(path.join(import.meta.dirname, "serve.ts")).href;

/** Runs serve() with Node as Rojo, so that `rojo serve …` runs serve.js: `rojo`, told which start it is. */
async function serving(t: TestContext, servePort: number, rojo: string) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "serve-"));
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	fs.writeFileSync(path.join(dir, "default.project.json"), JSON.stringify({ name: "game", servePort, tree: {} }));
	fs.writeFileSync(
		path.join(dir, "serve.js"),
		`const fs = require("node:fs");
const port = process.argv.at(-1);
fs.appendFileSync("starts", port + "\\n");
const start = fs.readFileSync("starts", "utf8").trim().split("\\n").length;
const listen = (code) => require("node:net").createServer(() => setTimeout(() => process.exit(code), 200)).listen(port, "127.0.0.1");
${rojo}`,
	);
	const driver = `import { serve } from ${JSON.stringify(SERVE)}; process.exit(await serve(process.execPath, "default.project.json"));`;
	const child = spawn(process.execPath, ["--input-type=module", "-e", driver], { cwd: dir });
	let output = "";
	child.stdout.on("data", (chunk) => {
		output += chunk;
		if (output.includes("stop me")) child.kill("SIGTERM");
	});
	child.stderr.on("data", (chunk) => (output += chunk));
	const status = await new Promise((resolve) => child.once("close", resolve));
	return { status, output, ports: fs.readFileSync(path.join(dir, "starts"), "utf8").trim().split("\n").map(Number) };
}

test("Rojo starts again on its port when it dies while it serves, and takes the next port when its own is taken", async (t) => {
	const other = net.createServer().listen(0, "127.0.0.1");
	t.after(() => other.close());
	await new Promise((resolve) => other.once("listening", resolve));
	const { port } = other.address() as net.AddressInfo;

	const { status, output, ports } = await serving(t, port, "listen(start === 1 ? 1 : 0);");
	assert.equal(status, 0, output);
	assert.equal(ports.length, 2, output);
	assert.equal(ports[0], ports[1]);
	assert.ok((ports[0] ?? 0) > port);
	assert.match(output, new RegExp(`Port ${port} is taken.*enter ${ports[0]}`));
	assert.match(output, /starts again: press Connect/);
});

// Its output stays open for as long as Rojo runs.
const signals = { skip: process.platform === "win32" && "Windows ends a process without a signal", timeout: 20_000 };
test("ended from outside, it ends Rojo too", signals, async (t) => {
	const { status, output } = await serving(t, 34872, 'setInterval(() => {}, 1000); console.log("stop me");');
	assert.equal(status, 0, output);
});

test("Rojo that can't start ends it, with Rojo's exit code", async (t) => {
	const { status, output, ports } = await serving(t, 34872, "process.exit(1);");
	assert.equal(status, 1, output);
	assert.equal(ports.length, 1, output);
});

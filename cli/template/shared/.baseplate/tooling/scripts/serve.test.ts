import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { pathToFileURL } from "node:url";

const SERVE = pathToFileURL(path.join(import.meta.dirname, "serve.ts")).href;
// Its own for each process, so that two games' tests can run at once, and below the ports the system hands out.
const PORT = 20_000 + (process.pid % 1000) * 10;

async function hold(t: TestContext, port: number): Promise<number> {
	// On Windows, a connection whose process ends is an error on this side.
	const server = net.createServer((socket) => socket.on("error", () => {})).listen(port, "127.0.0.1");
	t.after(() => server.close());
	await new Promise((resolve) => server.once("listening", resolve));
	return (server.address() as net.AddressInfo).port;
}

/** Runs serve() with Node as Rojo, so that `rojo serve …` runs serve.js: `rojo`, told which start it is. */
async function serving(t: TestContext, servePort: number, rojo: string) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "serve-"));
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	fs.writeFileSync(path.join(dir, "default.project.json"), JSON.stringify({ name: "game", servePort, tree: {} }));
	fs.writeFileSync(
		path.join(dir, "serve.js"),
		`const fs = require("node:fs");
const net = require("node:net");
const port = process.argv.at(-1);
fs.appendFileSync("starts", port + "\\n");
const start = fs.readFileSync("starts", "utf8").trim().split("\\n").length;
const listen = (code) => net.createServer().listen(port, "127.0.0.1", () => {
	console.log("Port: " + port);
	setTimeout(() => process.exit(code), 100);
});
const loseThePort = () => net.connect(port, "127.0.0.1").on("connect", () => setTimeout(listen, 300)).on("error", () => setTimeout(loseThePort, 20));
${rojo}`,
	);
	const driver = `import { serve } from ${JSON.stringify(SERVE)}; process.exit(await serve(process.execPath, "default.project.json"));`;
	const child = spawn(process.execPath, ["--input-type=module", "-e", driver], { cwd: dir });
	t.after(() => child.kill());
	let output = "";
	child.stdout.on("data", (chunk) => {
		output += chunk;
		if (output.includes("stop me")) child.kill("SIGTERM");
	});
	child.stderr.on("data", (chunk) => {
		output += chunk;
		const wanted = /take (\d+)/.exec(String(chunk))?.[1];
		if (wanted !== undefined) void hold(t, Number(wanted));
	});
	const status = await new Promise((resolve) => child.once("close", resolve));
	const starts = path.join(dir, "starts");
	assert.ok(fs.existsSync(starts), output);
	return { status, output, ports: fs.readFileSync(starts, "utf8").trim().split("\n").map(Number) };
}

test("Rojo starts again on its port when it dies while it serves, and takes the next port when its own is taken", async (t) => {
	const port = await hold(t, PORT);
	const { status, output, ports } = await serving(t, port, "listen(start === 1 ? 1 : 0);");
	assert.equal(status, 0, output);
	assert.equal(ports.length, 2, output);
	assert.equal(ports[0], ports[1]);
	assert.ok((ports[0] ?? 0) > port);
	assert.match(output, new RegExp(`Port ${port} is taken.*enter ${ports[0]}`));
	assert.match(output, /starts again: press Connect/);
});

test("Rojo that loses its port as it starts takes the next one, and one that crashes at once each time is given up", {
	timeout: 20_000,
}, async (t) => {
	const { status, output, ports } = await serving(
		t,
		PORT,
		'if (start === 1) { console.error("take " + port); loseThePort(); } else listen(1);',
	);
	assert.equal(status, 1, output);
	const [lost = 0, ...later] = ports;
	assert.deepEqual(later, Array(6).fill(later[0]), output);
	assert.ok((later[0] ?? 0) > lost, output);
	assert.match(output, new RegExp(`Port ${lost} is taken.*enter ${later[0]}`));
});

// Its output stays open for as long as Rojo runs.
const signals = { skip: process.platform === "win32" && "Windows ends a process without a signal", timeout: 20_000 };
test("ended from outside, it ends Rojo too", signals, async (t) => {
	const { status, output } = await serving(t, PORT, 'setInterval(() => {}, 1000); console.log("stop me");');
	assert.equal(status, 0, output);
});

test("Rojo that can't start ends it, with Rojo's exit code", async (t) => {
	const { status, output, ports } = await serving(t, PORT, "process.exit(1);");
	assert.equal(status, 1, output);
	assert.equal(ports.length, 1, output);
});

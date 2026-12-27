import assert from "node:assert/strict";
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { checksAtOnce, takeTurn } from "./turns.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "turns-"));
const started: ChildProcess[] = [];
after(() => {
	for (const child of started) child.kill("SIGKILL");
	fs.rmSync(root, { recursive: true, force: true });
});

/** A process that takes a turn, says so, and ends when its input does. */
function taker(folder: string, places: number) {
	const code = `const { takeTurn } = await import(${JSON.stringify(new URL("./turns.ts", import.meta.url).href)});
const waited = await takeTurn(${JSON.stringify(folder)}, ${places}, () => console.log("waits"));
console.log("goes " + waited);
process.stdin.resume().on("end", () => process.exit(0));`;
	const child = spawn(process.execPath, ["--input-type=module", "-e", code], { stdio: ["pipe", "pipe", "inherit"] });
	started.push(child);
	let output = "";
	child.stdout.on("data", (chunk: Buffer) => {
		output += chunk.toString();
	});
	const says = async (text: string | RegExp) => {
		while (output.search(text) === -1) await new Promise((resolve) => setTimeout(resolve, 10));
	};
	return { child, says, output: () => output };
}

test("a place goes to the next one when its owner ends, also when it was killed", async () => {
	const folder = path.join(root, "killed");
	const [first, second] = [taker(folder, 2), taker(folder, 2)];
	await Promise.all([first.says("goes false"), second.says("goes false")]);
	const third = taker(folder, 2);
	await third.says("waits");
	const fourth = taker(folder, 2);
	await fourth.says("waits");
	first.child.kill("SIGKILL");
	await third.says("goes true");
	assert.doesNotMatch(fourth.output(), /goes/);
	second.child.stdin.end();
	await fourth.says("goes true");
});

test("a ticket no process keeps, or an old one whose number another process has, holds up nobody", async () => {
	const folder = path.join(root, "left");
	fs.mkdirSync(folder);
	fs.writeFileSync(path.join(folder, "999999"), "1");
	const other = path.join(folder, `${process.ppid}`);
	fs.writeFileSync(other, "1");
	const old = new Date(Date.now() - 60 * 60_000);
	fs.utimesSync(other, old, old);
	assert.equal(await takeTurn(folder, 1), false);
	assert.deepEqual(fs.readdirSync(folder), [`${process.pid}`]);
});

test("a ticket that can't be removed gives nobody a turn early", async () => {
	const folder = path.join(root, "stuck");
	const owner = taker(folder, 1);
	await owner.says("goes false");
	// Windows refuses to delete a file that another process is deleting. A folder is refused everywhere.
	fs.mkdirSync(path.join(folder, "999999"));
	const next = taker(folder, 1);
	await next.says(/waits|goes/);
	assert.doesNotMatch(next.output(), /goes/);
	owner.child.stdin.end();
	await next.says("goes true");
});

test("a folder it can't make lets it go", async () => {
	fs.writeFileSync(path.join(root, "file"), "");
	assert.equal(await takeTurn(path.join(root, "file", "turns"), 1), false);
});

test("a machine does at least one check, and no more than its cores and memory allow", () => {
	const gb = 1024 ** 3;
	assert.equal(checksAtOnce(2, 2 * gb), 1);
	assert.equal(checksAtOnce(10, 24 * gb), 5);
	assert.equal(checksAtOnce(32, 16 * gb), 4);
});

test("what a check starts in CI is part of its turn too", () => {
	const code = `const { inTurn, takeMachineTurn } = await import(${JSON.stringify(new URL("./turns.ts", import.meta.url).href)});
await takeMachineTurn();
console.log(inTurn());`;
	const { BASEPLATE_TURN: _, ...env } = process.env;
	const run = spawnSync(process.execPath, ["--input-type=module", "-e", code], {
		encoding: "utf8",
		env: { ...env, CI: "true" },
	});
	assert.equal(run.stdout, "true\n", run.stderr);
});

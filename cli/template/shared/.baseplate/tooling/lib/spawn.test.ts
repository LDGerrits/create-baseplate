import assert from "node:assert/strict";
import { test } from "node:test";
import { runFor, spawnSync } from "./spawn.ts";

test("passes an argument with spaces whole, and has an error only when the program didn't start", () => {
	const ran = spawnSync("node", ["-p", "process.argv[1]", "a b"], { encoding: "utf8" });
	assert.equal(ran.stdout.trim(), "a b");
	assert.equal(ran.error, undefined);
	assert.ok(spawnSync("no-such-program", []).error instanceof Error);
});

test("gives a program's output and exit code, or leaves it running when its time is up", async () => {
	const print = "console.log('é'); console.error('no'); process.exitCode = 3;";
	const ended = await runFor(20, "node", ["-e", print]);
	assert.equal(ended.status, 3);
	assert.deepEqual(ended.output.split("\n").sort(), ["", "no", "é"]);

	const late = await runFor(3, "node", ["-e", "console.log(process.pid); setInterval(() => {}, 1000);"]);
	assert.equal(late.status, undefined);
	const child = Number(late.output);
	assert.ok(child > 0, late.output);
	assert.ok(process.kill(child, "SIGKILL"), "the program was stopped");
});

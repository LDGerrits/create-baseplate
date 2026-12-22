import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { runWithin, spawnSync } from "./spawn.ts";

test("passes an argument with spaces whole, and has an error only when the program didn't start", () => {
	const ran = spawnSync("node", ["-p", "process.argv[1]", "a b"], { encoding: "utf8" });
	assert.equal(ran.stdout.trim(), "a b");
	assert.equal(ran.error, undefined);
	assert.ok(spawnSync("no-such-program", []).error instanceof Error);
});

test("gives a program's output and exit code, or stops it with what it started when its time is up", async () => {
	const print = "console.log('é'); console.error('no'); process.exitCode = 3;";
	const ended = await runWithin(20, "node", ["-e", print]);
	assert.equal(ended.status, 3);
	assert.deepEqual(ended.output.split("\n").sort(), ["", "no", "é"]);

	const wait = "setInterval(() => {}, 1000);";
	const start = `const { pid } = require("node:child_process").spawn(process.execPath, ["-e", "${wait}"], { stdio: "inherit" }); console.log(pid); ${wait}`;
	const stopped = await runWithin(3, "node", ["-e", start]);
	assert.equal(stopped.status, undefined);
	const child = Number(stopped.output);
	assert.ok(child > 0, stopped.output);
	await sleep(100);
	assert.throws(() => process.kill(child, 0), "the program's own child still runs");
});

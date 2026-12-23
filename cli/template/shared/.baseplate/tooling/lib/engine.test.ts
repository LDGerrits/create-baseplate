import assert from "node:assert/strict";
import { test } from "node:test";
import { runEngine, silent, stoppedEarly } from "./engine.ts";
import { UNFINISHED } from "./unfinished.ts";

test("a run that reaches its limit on real time didn't finish, and the code isn't blamed", () => {
	const run = runEngine(process.execPath, ["-e", "for (;;) {}"], 0.5);
	const stopped = stoppedEarly(run, "the game", 0.5);
	assert.equal(stopped?.code, UNFINISHED);
	assert.match(stopped?.why ?? "", /didn't finish in 0\.5 s.*says nothing about the code/);
});

test("a run stopped from outside says by what", {
	skip: process.platform === "win32" && "Windows has no signals",
}, () => {
	const run = runEngine(process.execPath, ["-e", "process.kill(process.pid, 'SIGTERM')"]);
	assert.match(stoppedEarly(run, "the game")?.why ?? "", /^the game was stopped by SIGTERM/);
});

test("a run that ends by itself wasn't stopped", () => {
	const run = runEngine(process.execPath, ["-e", "process.exit(3)"]);
	assert.equal(run.status, 3);
	assert.equal(stoppedEarly(run, "the game"), undefined);
});

test("a script is blamed for silence only on a machine that had time for it", () => {
	assert.equal(silent("the story", 60, "busy").code, UNFINISHED);
	assert.equal(silent("the story", 60, "unknown").code, UNFINISHED);
	assert.match(silent("the story", 60, "unknown").why, /each time, a script probably loops/);
	assert.equal(silent("the story", 60, "calm").code, 1);
	assert.match(silent("the story", 60, "calm").why, /loops without yielding/);
});

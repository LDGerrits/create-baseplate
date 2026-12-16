import assert from "node:assert/strict";
import { test } from "node:test";
import { runEngine, stoppedEarly } from "./engine.ts";

test("a run that never returns is stopped at its limit, and says why", () => {
	const run = runEngine(process.execPath, ["-e", "for (;;) {}"], 0.5);
	assert.match(stoppedEarly(run, "the game", 0.5) ?? "", /still running after 0\.5 s of real time.*without yielding/);
});

test("a run stopped from outside says by what", {
	skip: process.platform === "win32" && "Windows has no signals",
}, () => {
	const run = runEngine(process.execPath, ["-e", "process.kill(process.pid, 'SIGTERM')"]);
	assert.match(stoppedEarly(run, "the game") ?? "", /^the game was stopped by SIGTERM/);
});

test("a run that ends by itself wasn't stopped", () => {
	const run = runEngine(process.execPath, ["-e", "process.exit(3)"]);
	assert.equal(run.status, 3);
	assert.equal(stoppedEarly(run, "the game"), undefined);
});

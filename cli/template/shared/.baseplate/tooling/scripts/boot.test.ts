import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const BOOT = path.join(import.meta.dirname, "boot.ts");

function boot(source: string, env: Record<string, string> = {}) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "boot-"));
	try {
		fs.writeFileSync(path.join(dir, "main.server.luau"), source);
		const tree = { $className: "DataModel", ServerScriptService: { main: { $path: "main.server.luau" } } };
		fs.writeFileSync(path.join(dir, "game.project.json"), JSON.stringify({ name: "boot", tree }));
		// The temporary folder is outside the game, where mise has no versions for its tools.
		return spawnSync(process.execPath, [BOOT], { cwd: dir, encoding: "utf8", env: { ...process.env, ...env } });
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

test("a game that starts passes", () => {
	const run = boot('print("hello")\n');
	assert.equal(run.status, 0, run.stdout + run.stderr);
});

test("an error after a wait fails, with its file and line", () => {
	const run = boot('task.wait(1)\nerror("boom")\n');
	assert.equal(run.status, 1, run.stdout + run.stderr);
	assert.match(run.stdout, /boom/);
	assert.match(run.stdout, /main\.server\.luau:2/);
});

test("a script that never yields fails, with where it is", () => {
	const run = boot("task.wait(1)\nwhile true do end\n", { R_ENGINE_SCRIPT_TIMEOUT: "0.2" });
	assert.equal(run.status, 1, run.stdout + run.stderr);
	assert.match(run.stdout, /ran on without yielding/);
	assert.match(run.stdout, /main\.server\.luau:2/);
});

test("a run that reached the limit on real time fails for an error before it, and else didn't finish", {
	skip: process.platform === "win32" && "the engine's stand-in is a shell script",
}, () => {
	const bin = fs.mkdtempSync(path.join(os.tmpdir(), "boot-engine-"));
	const capped = (...messages: string[]) => {
		const output = messages.map((message) => ({ kind: "error", message, side: "server" }));
		fs.writeFileSync(path.join(bin, "output.json"), JSON.stringify({ output }));
		return boot("", { PATH: `${bin}${path.delimiter}${process.env.PATH}` });
	};
	try {
		fs.writeFileSync(path.join(bin, "r-engine"), `#!/bin/sh\ncat '${bin}/output.json'\nexit 124\n`, { mode: 0o755 });
		const limit = [
			"Script timeout: exhausted allowed execution time",
			"after frame 9: reached wall-clock cap (120.0 s)",
		];
		const broken = capped("the shop is broken", ...limit);
		assert.equal(broken.status, 1, broken.stdout + broken.stderr);
		assert.match(broken.stdout, /has an error in[\s\S]*the shop is broken/);
		assert.doesNotMatch(broken.stdout, /Script timeout/);
		const slow = capped(...limit);
		assert.equal(slow.status, 124, slow.stdout + slow.stderr);
		assert.match(slow.stdout, /says nothing about the code/);
	} finally {
		fs.rmSync(bin, { recursive: true, force: true });
	}
});

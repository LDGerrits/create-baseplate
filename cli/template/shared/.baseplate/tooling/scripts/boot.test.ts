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

test("an error before the limit on real time fails, whatever ran out of time after it", () => {
	const source = 'task.spawn(function() error("the shop is broken") end)\ntask.wait(1)\nwhile true do end\n';
	const run = boot(source, { BASEPLATE_BOOT_SECONDS: "3" });
	assert.equal(run.status, 1, run.stdout + run.stderr);
	assert.match(run.stdout, /the shop is broken/);
	assert.doesNotMatch(run.stdout, /ran on without yielding/);
	const limit = boot("task.wait(1)\nwhile true do end\n", { BASEPLATE_BOOT_SECONDS: "3" });
	assert.equal(limit.status, 124, limit.stdout + limit.stderr);
});

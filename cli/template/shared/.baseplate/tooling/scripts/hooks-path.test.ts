import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { gitEnv } from "../lib/spawn.ts";
import { hooksOf, setHooksPath } from "./hooks-path.ts";

test("a hooks path that names ours in full becomes .githooks again, and someone else's stays", (t) => {
	const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "hooks-path-")));
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	const main = path.join(dir, "game");
	const worktree = path.join(dir, "worktree");
	const git = (cwd: string, ...args: string[]) => {
		const identity = ["-c", "user.name=t", "-c", "user.email=t", "-c", "commit.gpgsign=false"];
		const run = spawnSync("git", [...identity, ...args], { cwd, encoding: "utf8", env: gitEnv() });
		assert.equal(run.status, 0, run.stderr);
		return run.stdout.trim();
	};
	fs.mkdirSync(path.join(main, ".githooks"), { recursive: true });
	fs.writeFileSync(path.join(main, ".githooks/pre-commit"), "#!/bin/sh\n");
	fs.mkdirSync(path.join(main, "others"));
	git(main, "init", "--quiet");
	git(main, "add", "--all");
	git(main, "commit", "--quiet", "--no-verify", "--message", "first");
	git(main, "worktree", "add", "--quiet", worktree);

	const inFull = path.join(main, ".githooks");
	assert.equal(hooksOf(inFull, main, undefined), "own");
	assert.equal(hooksOf(inFull, worktree, main), "main");
	for (const from of [main, worktree]) {
		git(main, "config", "core.hooksPath", inFull);
		assert.equal(setHooksPath(from), undefined);
		assert.equal(git(main, "config", "--get", "core.hooksPath"), ".githooks");
	}
	for (const theirs of [path.join(main, "others"), path.join(dir, "gone/.githooks"), ".husky"]) {
		git(main, "config", "core.hooksPath", theirs);
		assert.equal(setHooksPath(main), theirs);
		assert.equal(git(main, "config", "--get", "core.hooksPath"), theirs);
	}
	git(main, "config", "--unset", "core.hooksPath");
	assert.equal(setHooksPath(main), undefined);
	assert.equal(git(main, "config", "--local", "--get", "core.hooksPath"), ".githooks");
});

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { writeRecord } from "./fingerprint.ts";
import { leftInStash } from "./set-aside.ts";

const GONE = 2 ** 22 + 1;

/** A repository where a commit of `staged.txt` was killed after it set aside the other two files. */
function killedCommit(t: TestContext) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "set-aside-"));
	// Inside a commit hook, git's variables would point these git commands at the outer repo.
	const saved = Object.entries(process.env).filter(([key]) => key.startsWith("GIT_"));
	for (const [key] of saved) delete process.env[key];
	t.after(() => {
		Object.assign(process.env, Object.fromEntries(saved));
		fs.rmSync(root, { recursive: true, force: true });
	});
	const git = (...args: string[]) => {
		const run = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
			cwd: root,
			encoding: "utf8",
		});
		assert.equal(run.status, 0, run.stderr);
		return run.stdout.trim();
	};
	const write = (file: string, text: string) => fs.writeFileSync(path.join(root, file), text);
	git("init", "-q", "-b", "main");
	write("half.txt", "old\n");
	git("add", "-A");
	git("commit", "-q", "-m", "start");
	write("half.txt", "older work\n");
	process.env.GIT_COMMITTER_DATE = "2020-01-01T00:00:00Z";
	git("stash", "push", "-q", "--message", "lint-staged automatic backup (before)");
	delete process.env.GIT_COMMITTER_DATE;
	write("staged.txt", "staged\n");
	git("add", "-A");
	write("half.txt", "new\n");
	write("new.txt", "untracked\n");
	const since = Date.now();
	git(
		"stash",
		"push",
		"-q",
		"--keep-index",
		"--include-untracked",
		"--message",
		"lint-staged automatic backup (killed)",
	);
	return { root, git, write, note: (pid = GONE) => writeRecord(root, "commit-sets-aside", `${pid} ${since}`) };
}

test("what a killed commit set aside is told once, with commands that put it back", (t) => {
	const { root, git, note } = killedCommit(t);
	assert.equal(leftInStash(root), undefined, "no commit here was killed");
	note(process.pid);
	assert.equal(leftInStash(root), undefined, "it still runs");
	note();
	const said = leftInStash(root) ?? "";
	assert.match(said, /work is safe in git's stash/);
	assert.equal(fs.existsSync(path.join(root, "new.txt")), false);
	for (const line of said.split("\n").filter((one) => one.startsWith("  git "))) {
		const run = spawnSync("sh", ["-c", line], { cwd: root, encoding: "utf8" });
		assert.equal(run.status, 0, run.stderr);
	}
	assert.equal(fs.readFileSync(path.join(root, "half.txt"), "utf8"), "new\n");
	assert.equal(fs.readFileSync(path.join(root, "new.txt"), "utf8"), "untracked\n");
	assert.equal(leftInStash(root), undefined);
	assert.equal(git("stash", "list").split("\n").length, 2);
});

test("a stash that holds nothing the folder lacks is dropped, and no other", (t) => {
	const { root, git, write, note } = killedCommit(t);
	write("half.txt", "new\n");
	write("new.txt", "untracked\n");
	git("stash", "store", "-m", "On main: mine", git("stash", "create"));
	note();
	assert.equal(leftInStash(root), undefined);
	assert.equal(git("stash", "list", "--format=%gs"), "On main: mine\nOn main: lint-staged automatic backup (before)");
});

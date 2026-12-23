import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { leftInStash, noteStash } from "./set-aside.ts";

const GONE = 2 ** 22 + 1;
const SET_ASIDE = ["stash", "push", "-q", "--keep-index", "--include-untracked", "--message"];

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
	git("config", "core.autocrlf", "false");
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
	noteStash(root);
	const file = path.join(root, ".git", "commit-sets-aside");
	const noted = fs.readFileSync(file, "utf8");
	git(...SET_ASIDE, "lint-staged automatic backup (killed)");
	return { root, git, write, note: (pid = GONE) => fs.writeFileSync(file, noted.replace(/^\d+/, `${pid}`)) };
}

test("what a killed commit set aside is told once, with commands that put it back", (t) => {
	const { root, git, note } = killedCommit(t);
	assert.equal(leftInStash(root), undefined, "it still runs");
	note();
	git("switch", "-q", "-c", "other");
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

test("work done since a killed commit isn't in the commands that overwrite", (t) => {
	const { root, write, note } = killedCommit(t);
	write("half.txt", "new, and more\n");
	note();
	const said = leftInStash(root) ?? "";
	assert.match(said, /git restore --source=\w+\^3 -- ":\/new\.txt"/);
	assert.doesNotMatch(said, /git restore .*half/);
	assert.match(said, /compare.*\n {2}git show "\w+:half\.txt"/);
});

test("a killed commit's stash stays when all of it is in the folder", (t) => {
	const { root, git, write, note } = killedCommit(t);
	write("half.txt", "new\n");
	write("new.txt", "untracked\n");
	note();
	assert.match(leftInStash(root) ?? "", /All of it is in the folder too/);
	assert.equal(git("stash", "list").split("\n").length, 2);
});

test("the backup of another worktree's commit is never taken for this one's", (t) => {
	const { root, git, note } = killedCommit(t);
	git("stash", "drop", "-q");
	const other = path.join(root, "other");
	git("worktree", "add", "-q", "--detach", other);
	fs.writeFileSync(path.join(other, "theirs.txt"), "theirs\n");
	git("-C", other, "add", "theirs.txt");
	fs.writeFileSync(path.join(other, "half.txt"), "theirs\n");
	git("-C", other, ...SET_ASIDE, "lint-staged automatic backup (theirs)");
	note();
	assert.equal(leftInStash(root), undefined);
});

test("a commit whose stash couldn't be put back keeps the note of it", (t) => {
	const { root, git } = killedCommit(t);
	const file = path.join(root, ".git", "commit-sets-aside");
	git("reset", "-q", "--hard");
	fs.writeFileSync(path.join(root, "staged.txt"), "again\n");
	git("add", "-A");
	fs.writeFileSync(path.join(root, "half.txt"), "new\n");
	const gone = noteStash(root);
	git(...SET_ASIDE, "lint-staged automatic backup (kept)");
	gone();
	assert.equal(fs.existsSync(file), true);
	git("stash", "drop", "-q");
	gone();
	assert.equal(fs.existsSync(file), false);
});

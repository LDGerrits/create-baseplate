import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { run } from "../../base/run.ts";

const git = (dir: string, ...args: string[]) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });

const isGitInstalled = () => spawnSync("git", ["--version"]).status === 0;

export function initGit(dir: string): string | undefined {
	if (!isGitInstalled()) return "git isn't installed, so the game isn't a git repo.";
	const inside = git(dir, "rev-parse", "--show-toplevel");
	if (inside.status === 0 && fs.realpathSync(inside.stdout.trim()) === fs.realpathSync(dir)) return undefined;
	if (inside.status === 0) {
		return `The game is inside the git repo at ${inside.stdout.trim()}, so it's part of that repo, not one of its own. To give it a repo of its own, create it somewhere else.`;
	}
	const init = git(dir, "init", "--quiet", "--initial-branch", "main");
	return init.status === 0 ? undefined : `git init failed, so the game isn't a git repo:\n${init.stderr.trim()}`;
}

/** False for a folder that isn't the top of its own repo, where a commit would land in someone else's. */
export function hasNoCommits(dir: string): boolean {
	const top = git(dir, "rev-parse", "--show-toplevel");
	if (top.status !== 0 || fs.realpathSync(top.stdout.trim()) !== fs.realpathSync(dir)) return false;
	return git(dir, "rev-parse", "--verify", "--quiet", "HEAD").status !== 0;
}

export const isTracked = (dir: string, file: string) => git(dir, "ls-files", "--error-unmatch", file).status === 0;

/** Whether git has the file as it is now, so replacing it loses nothing. */
export const isCommitted = (dir: string, file: string) =>
	isTracked(dir, file) && git(dir, "status", "--porcelain", "--", file).stdout === "";

/** Without a name and an email git refuses the commit, or makes up an identity from the machine's user and host names. */
export function hasGitIdentity(dir: string, env = process.env): boolean {
	const set = (key: string, variable: string) =>
		(env[variable] ?? "") !== "" || git(dir, "config", "--get", key).stdout.trim() !== "";
	return set("user.name", "GIT_AUTHOR_NAME") && set("user.email", "GIT_AUTHOR_EMAIL");
}

/**
 * Git on Windows doesn't read a file's executable bit, so it adds every file as not executable, and a
 * clone elsewhere couldn't start the agent hooks' shim or the commit hook: it gives each script back its bit.
 */
export function markScripts(dir: string, platform = process.platform) {
	if (platform !== "win32") return;
	const scripts = git(dir, "ls-files", "--stage", "-z")
		.stdout.split("\0")
		.flatMap((entry) => /^100644 \S+ \d\t(.+)$/s.exec(entry)?.[1] ?? [])
		.filter((file) => fs.readFileSync(path.join(dir, file)).subarray(0, 2).toString() === "#!");
	if (scripts.length > 0) git(dir, "update-index", "--chmod=+x", "--", ...scripts);
}

export async function commitAll(dir: string, message: string): Promise<string | undefined> {
	git(dir, "add", "--all");
	markScripts(dir);
	return run("git", ["commit", "--quiet", "--message", message], dir);
}

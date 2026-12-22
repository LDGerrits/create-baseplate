import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { markScripts } from "../../../template/shared/.baseplate/tooling/lib/script-modes.ts";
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

/** The file as the last commit has it. */
export function committedText(dir: string, file: string): string | undefined {
	const show = git(dir, "show", `HEAD:./${file}`);
	return show.status === 0 ? show.stdout : undefined;
}

/** Every file that differs from the last commit, those git doesn't know included; none in a folder that isn't a repo's top. */
export function uncommittedFiles(dir: string): string[] {
	if (!fs.existsSync(path.join(dir, ".git"))) return [];
	const args = ["status", "--porcelain", "-z", "--untracked-files=all", "--no-renames"];
	const status = spawnSync("git", args, { cwd: dir, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
	return status.status === 0 ? status.stdout.split("\0").flatMap((entry) => entry.slice(3) || []) : [];
}

/** Which of these paths differ from the last commit; none where there is no commit to go back to. */
export function changedFiles(dir: string, paths: string[]): string[] {
	if (paths.length === 0) return [];
	const diff = git(dir, "diff", "--name-only", "--relative", "HEAD", "--", ...paths);
	return diff.status === 0 ? diff.stdout.split("\n").filter(Boolean) : [];
}

/** Without a name and an email git refuses the commit, or makes up an identity from the machine's user and host names. */
export function hasGitIdentity(dir: string, env = process.env): boolean {
	const set = (key: string, variable: string) =>
		(env[variable] ?? "") !== "" || git(dir, "config", "--get", key).stdout.trim() !== "";
	return set("user.name", "GIT_AUTHOR_NAME") && set("user.email", "GIT_AUTHOR_EMAIL");
}

export async function commitAll(dir: string, message: string): Promise<string | undefined> {
	git(dir, "add", "--all");
	markScripts(dir);
	return run("git", ["commit", "--quiet", "--message", message], dir);
}

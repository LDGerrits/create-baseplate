// The check while you work looks only at what a change can affect. Before commits leave this machine, all of it runs
// once (`--all`) on exactly what is pushed: here when these are the files on disk, else in a worktree made for it.
// What it passed on is kept for every worktree, so a push of that again waits for nothing.
import fs from "node:fs";
import path from "node:path";
import { stateId } from "../lib/fingerprint.ts";
import { spawnSync } from "../lib/spawn.ts";
import { checkCommands } from "../lib/the-check.ts";
import { isRunning } from "../lib/turns.ts";
import { fullyPassed } from "../lib/unchanged.ts";
import { UNFINISHED } from "../lib/unfinished.ts";

/**
 * The commits that a push brings to a branch, from what git gives its hook: a line for each ref, with its name and
 * commit here and its name and commit there. A branch that is deleted has none, and a tag names what was pushed.
 */
export function pushedCommits(lines: string): string[] {
	const commits = lines.split("\n").flatMap((line) => {
		const [, sha = "", to = ""] = line.trim().split(" ");
		return /^0*$/.test(sha) || !to.startsWith("refs/heads/") ? [] : [sha];
	});
	return [...new Set(commits)];
}

export const whyNot = (code: number) =>
	code === UNFINISHED
		? "the check above ran out of time, which says nothing about the code. Change nothing for it, and push again."
		: "the check above didn't pass. Fix what it names, commit that and push again.";

if (import.meta.main) {
	// Git sets some for its hooks, which would point the check's own git commands in a worktree back here.
	const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
	for (const name of Object.keys(process.env)) if (!(name in env)) delete process.env[name];
	const git = (...args: string[]) => {
		const run = spawnSync("git", args, { encoding: "utf8" });
		return run.status === 0 ? run.stdout.trim() : undefined;
	};
	/** The exit code of the first command that didn't pass, or 0. */
	const check = (cwd: string) => {
		for (const [command = "", ...args] of checkCommands("ci")) {
			const run = spawnSync(command, args, { cwd, stdio: "inherit", env: { ...env, BASEPLATE_CHECK_ALL: "1" } });
			if (run.status !== 0) return run.status ?? 1;
		}
		return 0;
	};

	const root = process.cwd();
	const folder = path.resolve(git("rev-parse", "--git-common-dir") ?? ".git", "baseplate-push");
	const remove = (worktree: string) => {
		git("worktree", "remove", "--force", worktree);
		fs.rmSync(worktree, { recursive: true, force: true });
		git("worktree", "prune");
	};
	const left = fs.existsSync(folder) ? fs.readdirSync(folder) : [];
	for (const name of left) if (!isRunning(Number(name))) remove(path.join(folder, name));

	/** Checks the commit in a worktree of its own, for a push of something else than the files on disk. */
	const checkApart = (sha: string) => {
		const worktree = path.join(folder, `${process.pid}`);
		for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
			process.once(signal, () => {
				remove(worktree);
				process.exit(1);
			});
		try {
			if (git("worktree", "add", "--detach", worktree, sha) === undefined) {
				console.error(`pre-push: git couldn't make a worktree in ${folder} to check the commit in.`);
				return 1;
			}
			return check(path.join(worktree, git("rev-parse", "--show-prefix") ?? ""));
		} finally {
			remove(worktree);
		}
	};

	for (const sha of pushedCommits(fs.readFileSync(0, "utf8"))) {
		// Nothing here is new to the remotes, as when a branch is made of one that is there.
		if (git("rev-list", "--max-count=1", sha, "--not", "--remotes") === "") continue;
		const tree = git("rev-parse", `${sha}^{tree}`);
		if (tree === undefined || fullyPassed(root, tree)) continue;
		console.log(`pre-push: running the whole check (--all) on ${sha.slice(0, 8)} before it is pushed.`);
		const code = stateId(root, "files") === tree ? check(root) : checkApart(sha);
		if (code === 0) continue;
		console.error(`pre-push: nothing was pushed: ${whyNot(code)}`);
		process.exit(1);
	}
}

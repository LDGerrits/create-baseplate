// The commit hook sets aside what isn't staged in a git stash while it checks, and a hook that is killed leaves
// it there: the work is gone from the folder, and the stash, which all worktrees share, doesn't say whose it is.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { readRecord, recordFile, writeRecord } from "./fingerprint.ts";
import { isRunning } from "./turns.ts";

const RECORD = "commit-sets-aside";

/** Notes that this process may leave a stash, until the returned function is called. */
export function noteStash(root: string): () => void {
	writeRecord(root, RECORD, `${process.pid} ${Date.now()}`);
	return () => forget(root);
}

function forget(root: string) {
	const file = recordFile(root, RECORD);
	if (file !== undefined) fs.rmSync(file, { force: true });
}

/**
 * What an earlier commit here that was killed left in the stash, to tell once. When all of it is in the folder
 * too, that entry is dropped instead; other entries are never touched.
 */
export function leftInStash(root: string): string | undefined {
	const [pid = "", since = ""] = (readRecord(root, RECORD) ?? "").split(" ");
	if (pid === "" || isRunning(Number(pid))) return undefined;
	forget(root);
	const git = (...args: string[]) => {
		const run = spawnSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
		return run.status === 0 ? run.stdout : "";
	};
	const branch = git("symbolic-ref", "--quiet", "--short", "HEAD").trim() || "(no branch)";
	const entries = git("stash", "list", "--format=%H%x09%ct%x09%gd%x09%gs").split("\n");
	const own = entries
		.map((line) => line.split("\t"))
		.findLast(
			([, made, , said]) =>
				Number(made) >= Math.floor(Number(since) / 1000) &&
				said?.startsWith(`On ${branch}: lint-staged automatic backup`),
		);
	const [stash = "", , entry = ""] = own ?? [];
	if (stash === "") return undefined;

	const top = git("rev-parse", "--show-toplevel").trim();
	const paths = (listed: string) => listed.split("\0").filter((file) => file !== "");
	const differs = (tree: string) => (file: string) =>
		!fs.existsSync(path.join(top, file)) ||
		git("rev-parse", `${tree}:${file}`) !== git("hash-object", "--", path.join(top, file));
	const changed = paths(git("diff", "--name-only", "--no-renames", "--diff-filter=d", "-z", `${stash}^2`, stash));
	const untracked = paths(git("ls-tree", "-r", "--full-tree", "--name-only", "-z", `${stash}^3`));
	const lost: [string, string[]][] = [
		[stash, changed.filter(differs(stash))],
		[`${stash}^3`, untracked.filter(differs(`${stash}^3`))],
	];
	if (lost.every(([, files]) => files.length === 0)) {
		git("stash", "drop", "--quiet", entry);
		return undefined;
	}
	const restore = lost.flatMap(([tree, files]) =>
		files.length === 0
			? []
			: [`  git restore --source=${tree} -- ${files.map((file) => JSON.stringify(`:/${file}`)).join(" ")}`],
	);
	return `An earlier commit here was stopped while what it left out was set aside. That work is safe in git's stash; to put it back in the folder:\n${restore.join("\n")}\nThen drop the entry: find ${stash.slice(0, 8)} in \`git stash list --format="%h %gd"\`. The other entries aren't yours.`;
}

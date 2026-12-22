// The commit hook sets aside what isn't staged in a git stash while it checks, and a hook that is killed leaves
// it there: the work is gone from the folder, and the stash, which all worktrees share, doesn't say whose it is.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { readRecord, recordFile, stateId, writeRecord } from "./fingerprint.ts";
import { isRunning } from "./turns.ts";

const RECORD = "commit-sets-aside";

const gitIn =
	(cwd: string) =>
	(...args: string[]) => {
		const run = spawnSync("git", args, { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
		return run.status === 0 ? run.stdout : "";
	};

/** The stash that the commit this folder has a record of made: on its commit, with what it had staged, since it began. */
function recorded(root: string): string | undefined {
	const [, since = "", head = "", index = ""] = (readRecord(root, RECORD) ?? "").split(" ");
	if (index === "") return undefined;
	const git = gitIn(root);
	return git("stash", "list", "--format=%H%x09%ct%x09%gs")
		.split("\n")
		.map((line) => line.split("\t"))
		.findLast(
			([stash, made, said]) =>
				Number(made) >= Math.floor(Number(since) / 1000) &&
				said?.includes("lint-staged automatic backup") === true &&
				git("rev-parse", `${stash}^1`, `${stash}^2^{tree}`).trim() === `${head}\n${index}`,
		)?.[0];
}

function forget(root: string) {
	const file = recordFile(root, RECORD);
	if (file !== undefined) fs.rmSync(file, { force: true });
}

/** Notes what tells the stash this commit may make from others. Call the returned function once the stash should be gone. */
export function noteStash(root: string): () => void {
	const head = gitIn(root)("rev-parse", "HEAD").trim();
	writeRecord(root, RECORD, `${process.pid} ${Date.now()} ${head} ${stateId(root, "index") ?? ""}`);
	return () => {
		if (recorded(root) === undefined) forget(root);
	};
}

/**
 * What an earlier commit in this folder that has ended left in the stash, to tell once. It changes nothing: a
 * stash can hold the only copy of someone's work.
 */
export function leftInStash(root: string): string | undefined {
	const [pid] = (readRecord(root, RECORD) ?? "").split(" ");
	if (!pid || isRunning(Number(pid))) return undefined;
	const stash = recorded(root);
	forget(root);
	if (stash === undefined) return undefined;

	const git = gitIn(root);
	const top = git("rev-parse", "--show-toplevel").trim();
	const paths = (listed: string) => listed.split("\0").filter((file) => file !== "");
	const blob = (tree: string, file: string) => git("rev-parse", "--verify", "--quiet", `${tree}:${file}`);
	const restore: string[] = [];
	const compare: string[] = [];
	const sort = (tree: string, files: string[]) => {
		const missing: string[] = [];
		for (const file of files) {
			const at = path.join(top, file);
			const now = fs.existsSync(at) ? git("hash-object", "--", at) : undefined;
			if (now === blob(tree, file)) continue;
			// As the commit left it, or changed since, which putting it back would undo.
			if (now === undefined || now === blob(`${stash}^2`, file)) missing.push(JSON.stringify(`:/${file}`));
			else compare.push(`  git show ${JSON.stringify(`${tree}:${file}`)}`);
		}
		if (missing.length > 0) restore.push(`  git restore --source=${tree} -- ${missing.join(" ")}`);
	};
	sort(stash, paths(git("diff", "--name-only", "--no-renames", "--diff-filter=d", "-z", `${stash}^2`, stash)));
	sort(`${stash}^3`, paths(git("ls-tree", "-r", "--full-tree", "--name-only", "-z", `${stash}^3`)));

	return [
		"An earlier commit here was stopped while what it left out was set aside. That work is safe in git's stash.",
		...(restore.length > 0 ? ["To put it back in the folder:", ...restore] : []),
		...(compare.length > 0
			? [
					"These files changed since, so compare them with what was set aside before you take anything over:",
					...compare,
				]
			: []),
		...(restore.length + compare.length === 0 ? ["All of it is in the folder too."] : []),
		`Then drop the entry: find ${stash.slice(0, 8)} in \`git stash list --format="%h %gd"\`. The other entries aren't yours.`,
	].join("\n");
}

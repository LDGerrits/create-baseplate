import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const git = (dir: string, ...args: string[]) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });

/**
 * Where git ignores the executable bit on disk (`core.fileMode` false, as Git for Windows sets it), it
 * stages every new file without it, and a clone on macOS or Linux couldn't run the agent hooks' shim or
 * the commit hook: each staged file that starts with `#!` gets the bit back.
 */
export function markScripts(dir: string) {
	if (git(dir, "config", "--bool", "core.fileMode").stdout.trim() !== "false") return;
	const staged = new Set(git(dir, "diff", "--cached", "--name-only", "--diff-filter=AM", "-z").stdout.split("\0"));
	const scripts = git(dir, "ls-files", "--stage", "-z")
		.stdout.split("\0")
		.flatMap((entry) => /^100644 \S+ \d\t(.+)$/s.exec(entry)?.[1] ?? [])
		.filter((file) => staged.has(file))
		.filter((file) => {
			const at = path.join(dir, file);
			return fs.existsSync(at) && fs.readFileSync(at).subarray(0, 2).toString() === "#!";
		});
	if (scripts.length > 0) git(dir, "update-index", "--chmod=+x", "--", ...scripts);
}

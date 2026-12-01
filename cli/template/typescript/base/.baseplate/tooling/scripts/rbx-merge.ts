import spawn from "cross-spawn";

export type Run = (command: string, args: string[]) => { status: number | null; stdout: string; stderr: string };

const realRun: Run = (command, args) => {
	const result = spawn.sync(command, args, { encoding: "utf8" });
	return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
};

/**
 * Sets this clone up to diff and merge the world's .rbxm files as text with rbx-merge. Git takes a
 * diff or merge driver only from the clone's own config, never from a committed file, so each clone
 * runs this once; rerunning it changes nothing. The drivers point at the tool's path in mise's
 * install folder, which a terminal without mise activated can't find on PATH, so a new version of
 * the tool needs a rerun (`mise run install` does it). Returns why it did nothing, or undefined.
 */
export function installRbxMerge(run: Run = realRun): "no repository" | "no rbx-merge" | "failed" | undefined {
	if (run("git", ["rev-parse", "--git-dir"]).status !== 0) return "no repository";
	const which = run("mise", ["which", "rbx-merge"]);
	// A path git's shell can read: Windows backslashes would be taken as escapes.
	const tool = which.stdout.trim().replaceAll("\\", "/");
	if (which.status !== 0 || tool === "") return "no rbx-merge";
	return run(tool, ["install", "--driver-path", tool]).status === 0 ? undefined : "failed";
}

/**
 * Whether git shows `file` (a path from the working folder) as rbx-merge's text in this clone, in
 * `git diff` and `git cat-file --textconv`: it has a diff driver with a textconv, which `installRbxMerge`
 * sets up. Without one, git gives a model's bytes.
 */
export function diffsAsText(file: string, run: Run = realRun): boolean {
	const attribute = run("git", ["check-attr", "diff", "--", file]);
	const driver = attribute.stdout.trim().split(": ").at(-1);
	if (attribute.status !== 0 || driver === undefined || ["set", "unset", "unspecified"].includes(driver)) return false;
	return run("git", ["config", `diff.${driver}.textconv`]).stdout.trim() !== "";
}

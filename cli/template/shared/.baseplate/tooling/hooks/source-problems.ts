import { spawnSync } from "node:child_process";

/** The lines of the source rules' output that are about one of these files (`file: message`, `file:line message`). */
export function sourceProblems(output: string, files: readonly string[]): string[] {
	if (files.length === 0) return [];
	return output
		.split(/\r?\n/)
		.filter((line) => files.some((file) => line.startsWith(`${file}:`)))
		.map((line) => line.trim());
}

/** The source rules (`scripts/check-sources.ts`, the check's own step) run over the game, narrowed to these written files. */
export function writtenSourceProblems(root: string, files: readonly string[]): string[] {
	if (files.length === 0) return [];
	const ran = spawnSync(process.execPath, [".baseplate/tooling/scripts/check-sources.ts"], {
		cwd: root,
		encoding: "utf8",
		stdio: ["ignore", "ignore", "pipe"],
	});
	return sourceProblems(ran.stderr ?? "", files);
}

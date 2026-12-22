import { spawn } from "node:child_process";

/** The lines of the source rules' output that are about one of these files (`file: message`, `file:line message`). */
export function sourceProblems(output: string, files: readonly string[]): string[] {
	if (files.length === 0) return [];
	return output
		.split(/\r?\n/)
		.filter((line) => files.some((file) => line.startsWith(`${file}:`)))
		.map((line) => line.trim());
}

/** The source rules (`scripts/check-sources.ts`, the check's own step) run over the game, narrowed to these written files. */
export async function writtenSourceProblems(root: string, files: readonly string[]): Promise<string[]> {
	if (files.length === 0) return [];
	return new Promise((resolve) => {
		const rules = spawn(process.execPath, [".baseplate/tooling/scripts/check-sources.ts"], {
			cwd: root,
			stdio: ["ignore", "ignore", "pipe"],
		});
		let said = "";
		rules.stderr.setEncoding("utf8").on("data", (chunk: string) => {
			said += chunk;
		});
		rules.on("error", () => resolve([]));
		rules.on("close", () => resolve(sourceProblems(said, files)));
	});
}

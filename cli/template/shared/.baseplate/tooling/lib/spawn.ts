// Starts a program by name. On Windows Node finds only an .exe, and its shell option splits arguments
// at spaces: cross-spawn does neither. The hooks also run in a new clone, before it is installed.
import * as node from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

function crossSpawn(): (typeof node.spawn & { sync: typeof node.spawnSync }) | undefined {
	try {
		return createRequire(import.meta.url)("cross-spawn");
	} catch {
		return undefined;
	}
}

export const spawn = ((...args: Parameters<typeof node.spawn>) =>
	(crossSpawn() ?? node.spawn)(...args)) as typeof node.spawn;

export const spawnSync = ((...args: Parameters<typeof node.spawnSync>) => {
	const { error, ...ran } = (crossSpawn()?.sync ?? node.spawnSync)(...args);
	// cross-spawn's error is null when there is none, where Node leaves it out.
	return error ? { ...ran, error } : ran;
}) as typeof node.spawnSync;

/** The environment without a git hook's variables (GIT_DIR, GIT_INDEX_FILE), which would point git at another repository. */
export const gitEnv = (extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
	...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_"))),
	...extra,
});

/**
 * Runs a program and gives what it wrote. One still running after `seconds` goes on by itself, also when this
 * process ends; `status` is then undefined.
 */
export function runFor(
	seconds: number,
	command: string,
	args: string[],
): Promise<{ status?: number | null; output: string }> {
	return new Promise((resolve, reject) => {
		// A pipe would end with this process, and the program with the pipe.
		const folder = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-run-"));
		const file = path.join(folder, "output.txt");
		const out = fs.openSync(file, "w");
		const child = spawn(command, args, { stdio: ["ignore", out, out], detached: true, windowsHide: true });
		fs.closeSync(out);
		const output = () => fs.readFileSync(file, "utf8");
		const limit = setTimeout(() => {
			child.unref();
			resolve({ output: output() });
		}, seconds * 1000);
		child.on("error", (error) => {
			clearTimeout(limit);
			reject(error);
		});
		child.on("close", (status) => {
			clearTimeout(limit);
			resolve({ status, output: output() });
			fs.rmSync(folder, { recursive: true, force: true });
		});
	});
}

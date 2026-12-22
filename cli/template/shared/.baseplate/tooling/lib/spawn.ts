// Starts a program by name. On Windows Node finds only an .exe, and its shell option splits arguments
// at spaces: cross-spawn does neither. The hooks also run in a new clone, before it is installed.
import * as node from "node:child_process";
import { createRequire } from "node:module";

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

function stopTree(pid: number): void {
	if (process.platform === "win32") {
		node.spawnSync("taskkill", ["/T", "/F", "/PID", `${pid}`]);
		return;
	}
	const running = node.spawnSync("ps", ["-A", "-o", "pid=,ppid="], { encoding: "utf8" }).stdout ?? "";
	const pairs = running.split("\n").map((line) => line.trim().split(/\s+/).map(Number));
	const tree = [pid];
	for (const parent of tree) tree.push(...pairs.flatMap(([child = 0, of]) => (of === parent ? [child] : [])));
	for (const one of tree) {
		try {
			process.kill(one, "SIGKILL");
		} catch {}
	}
}

/**
 * Runs a program and gives what it wrote. After `seconds` it stops the program and everything that one
 * started, which `spawnSync`'s own timeout leaves running; `status` is then undefined.
 */
export function runWithin(
	seconds: number,
	command: string,
	args: string[],
): Promise<{ status?: number | null; output: string }> {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
		let output = "";
		for (const stream of [child.stdout, child.stderr]) {
			stream?.setEncoding("utf8").on("data", (text: string) => {
				output += text;
			});
		}
		const limit = setTimeout(() => {
			if (child.pid !== undefined) stopTree(child.pid);
			child.stdout?.destroy();
			child.stderr?.destroy();
			resolve({ output });
		}, seconds * 1000);
		child.on("error", reject);
		child.on("close", (status) => {
			clearTimeout(limit);
			resolve({ status, output });
		});
	});
}

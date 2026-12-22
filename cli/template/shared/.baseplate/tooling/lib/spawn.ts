// Node's spawn and spawnSync, for a tool that may be a .cmd file on Windows. Node starts one only through a
// shell, which splits every argument at its spaces: cross-spawn quotes them.
import * as node from "node:child_process";
import { createRequire } from "node:module";

type CrossSpawn = typeof node.spawn & { sync: typeof node.spawnSync };

// Looked up at each call: the hooks of a new clone run before its packages are installed, and install them.
function crossSpawn(): CrossSpawn | undefined {
	try {
		return createRequire(import.meta.url)("cross-spawn") as CrossSpawn;
	} catch {
		return undefined;
	}
}

export const spawn = ((...args: Parameters<typeof node.spawn>) =>
	(crossSpawn() ?? node.spawn)(...args)) as typeof node.spawn;

export const spawnSync = ((...args: Parameters<typeof node.spawnSync>) =>
	(crossSpawn()?.sync ?? node.spawnSync)(...args)) as typeof node.spawnSync;

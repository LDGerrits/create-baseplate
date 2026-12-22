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

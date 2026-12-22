import path from "node:path";
import { type Mount, mountOfFile, type Side } from "./game.ts";

const SENT: Record<Side, string> = {
	server: "never leaves the server",
	client: "is sent to every client",
	shared: "is sent to every client",
};

/**
 * A source the project file mounts nowhere, and one whose folder says another side than its mount:
 * server/ in what clients get, or client/ in what they don't.
 */
export function placementErrors(files: string[], mounts: Mount[], projectFile: string): string[] {
	const errors: string[] = [];
	const reported = new Set<string>();
	for (const file of files) {
		const mount = mountOfFile(mounts, file)?.mount;
		if (mount === undefined) {
			const mounted = [...new Set(mounts.map((each) => each.path))];
			const known = mounted.length > 0 && mounted.length <= 6 ? ` (${mounted.join(", ")})` : "";
			errors.push(
				`${file}: ${projectFile} mounts no folder that holds it, so it isn't in the game. Move it into one it mounts${known}, or mount its folder.`,
			);
			continue;
		}
		const above = path.posix.dirname(mount.path);
		const folders = path.posix.relative(above, path.posix.dirname(file)).split("/");
		const wrong = mount.side === "server" ? /^client$/i : /^server$/i;
		const depth = folders.findIndex((folder) => wrong.test(folder));
		const folder = path.posix.join(above, ...folders.slice(0, depth + 1));
		if (depth === -1 || reported.has(folder)) continue;
		reported.add(folder);
		const fix = depth === 0 ? "Mount it on another service" : `Move it out of ${mount.path}/`;
		errors.push(
			`${file}: ${projectFile} mounts ${mount.path}/ on ${mount.instance.join(".")}, so ${folder}/ ${SENT[mount.side]}. ${fix}, or rename the folder if it's meant to be there.`,
		);
	}
	return errors;
}

/** A script beside a module that gets the same name in the game, where `script.Parent.Shop` then finds either. */
export function namesakeErrors(files: string[]): string[] {
	const byName = new Map(files.map((file) => [file.replace(/\.\w+$/, ""), file]));
	return files.flatMap((file) => {
		const name = file.replace(/\.\w+$/, "");
		const module = byName.get(name.replace(/\.(server|client)$/, ""));
		if (module === undefined || module === file) return [];
		const instance = path.posix.basename(module).replace(/\.\w+$/, "");
		return [
			`${file}: it and ${path.posix.basename(module)} are both named ${instance} in the game, so script.Parent.${instance} can be either one: rename one of them.`,
		];
	});
}

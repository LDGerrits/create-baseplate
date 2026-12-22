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
		const folders = file
			.slice(mount.path.length + 1)
			.split("/")
			.slice(0, -1);
		const wrong = mount.side === "server" ? /^client$/i : /^server$/i;
		const depth = folders.findIndex((folder) => wrong.test(folder));
		const folder = [mount.path, ...folders.slice(0, depth + 1)].join("/");
		if (depth === -1 || reported.has(folder)) continue;
		reported.add(folder);
		errors.push(
			`${file}: ${projectFile} mounts ${mount.path}/ on ${mount.instance.join(".")}, so ${folder}/ ${SENT[mount.side]}. Move it out of ${mount.path}/, or rename the folder if it's meant to be there.`,
		);
	}
	return errors;
}

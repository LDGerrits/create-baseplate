import fs from "node:fs";
import path from "node:path";

const configsIn = (dir: string, folder: string): string[] => {
	try {
		return fs
			.readdirSync(path.join(dir, folder))
			.filter((name) => name.endsWith(".rogen.json"))
			.map((name) => (folder === "." ? name : `${folder}/${name}`));
	} catch {
		return [];
	}
};

/** The Rogen configs of a game made before Baseplate dropped Rogen, at its root and in its places. */
export function rogenConfigs(dir: string): string[] {
	let places: string[] = [];
	try {
		places = fs.readdirSync(path.join(dir, "projects"));
	} catch {}
	return [...configsIn(dir, "."), ...places.flatMap((place) => configsIn(dir, `projects/${place}`))];
}

export const rogenNote = (configs: string[]) =>
	`${configs.join(", ")} ${configs.length === 1 ? "is" : "are"} no longer supported: create-baseplate stopped using Rogen, so nothing writes the project file from it and the tooling no longer runs it. Move the code to Rojo's layout (src/server, src/client and src/shared, each mounted by a default.project.json you write) and delete the Rogen config.`;

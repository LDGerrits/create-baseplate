import fs from "node:fs";
import path from "node:path";

const MOVED =
	/\.baseplate\/tooling\/(?:hooks\/(game|fingerprint)|scripts\/(rules|tool-pins|updates|rojo-project|sides|layer-edges|code|layers|side-apis))\.ts\b/g;

export function toolingImports(dir: string): Record<string, string> {
	const places = path.join(dir, "projects");
	const folders = [
		".",
		...(fs.existsSync(places)
			? fs
					.readdirSync(places, { withFileTypes: true })
					.filter((entry) => entry.isDirectory())
					.map((entry) => `projects/${entry.name}`)
			: []),
	];
	const changed: Record<string, string> = {};
	for (const folder of folders) {
		for (const entry of fs.readdirSync(path.join(dir, folder), { withFileTypes: true })) {
			if (!entry.isFile() || !entry.name.endsWith(".config.ts")) continue;
			const file = path.posix.join(folder, entry.name);
			const text = fs.readFileSync(path.join(dir, file), "utf8");
			const next = text.replace(MOVED, (_, hook, script) => `.baseplate/tooling/lib/${hook ?? script}.ts`);
			if (next !== text) changed[file] = next;
		}
	}
	return changed;
}

import fs from "node:fs";
import path from "node:path";

/** Every file and link under a folder, by its path from there with `/`, without what is installed. */
export function filesUnder(dir: string): string[] {
	const found: string[] = [];
	const walk = (folder: string) => {
		for (const entry of fs.readdirSync(path.join(dir, folder), { withFileTypes: true })) {
			const file = folder === "" ? entry.name : `${folder}/${entry.name}`;
			if (!entry.isDirectory()) found.push(file);
			else if (entry.name !== "node_modules") walk(file);
		}
	};
	walk("");
	return found.sort();
}

export const readIfThere = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined);

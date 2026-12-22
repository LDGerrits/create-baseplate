import fs from "node:fs";
import path from "node:path";
import { filesUnder } from "../../base/files.ts";

const TEMPLATE_NAME = "my-game";

/** Writes the game's name where the starter's files have the template's. */
export function setProjectName(dir: string, name: string) {
	for (const file of filesUnder(dir)) {
		const at = path.join(dir, file);
		const text = fs.readFileSync(at, "utf8");
		if (text.includes(TEMPLATE_NAME)) fs.writeFileSync(at, text.replaceAll(TEMPLATE_NAME, name));
	}
}

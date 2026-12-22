import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { filesUnder } from "./files.ts";

const DIST = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = fs.existsSync(path.join(DIST, "template"))
	? path.join(DIST, "template")
	: path.join(DIST, "..", "..", "template");
export const templateRoot = (language: string) => path.join(TEMPLATE, language);
export const templateBase = (language: string) => path.join(TEMPLATE, language, "base");
/** The kit both languages share, which each language's own kit.json adds to. */
export const sharedKit = path.join(TEMPLATE, "kit.json");
export const templateKit = (language: string) => path.join(TEMPLATE, language, "kit.json");
export const templateEmpty = (language: string) => path.join(TEMPLATE, language, "empty");
export const templateExtras = (language: string) => path.join(TEMPLATE, language, "extras");
export const DOCS_DIR = path.join(DIST, "docs");
// npm doesn't pack symbolic links, so a built template lists them in this file, and holds a .gitignore as _gitignore.
export const SYMLINKS_FILE = "_symlinks.json";

/** The files of a folder of the template, by the names a game has them under. */
export const templateFiles = (folder: string) =>
	filesUnder(folder)
		.filter((file) => file !== SYMLINKS_FILE)
		.map((file) => file.replace(/(^|\/)_gitignore$/, "$1.gitignore"));

/** Where a folder of the template holds the file a game has as `file`. */
export function templateFile(folder: string, file: string): string {
	const packed = path.join(folder, file.replace(/(^|\/)\.gitignore$/, "$1_gitignore"));
	return fs.existsSync(packed) ? packed : path.join(folder, file);
}

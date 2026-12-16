import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
// npm doesn't pack symbolic links.
export const SYMLINKS_FILE = "_symlinks.json";

import fs from "node:fs";
import path from "node:path";
import { templateExtras } from "../../base/template.ts";
import type { Language } from "./language.ts";

export interface TextReplacement {
	file: string;
	from: string;
	to: string;
}

export interface Manifest {
	removeFiles?: string[];
	replaceAgentsSection?: string;
	replaceText?: TextReplacement[];
}

export const manifestOf = (language: Language, name: string, value: string): Manifest | undefined => {
	const file = path.join(templateExtras(language), name, value, "addon.json");
	return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Manifest) : undefined;
};

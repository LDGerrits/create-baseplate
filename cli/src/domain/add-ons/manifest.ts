import fs from "node:fs";
import path from "node:path";
import { templateExtras } from "../../base/template.ts";
import type { Language } from "./language.ts";

export interface TextReplacement {
	file: string;
	from: string;
	to: string;
}

export interface Variant {
	when: string;
	files?: string;
	replaceText?: TextReplacement[];
}

export interface Manifest {
	dependencies?: Record<string, string>;
	serverDependencies?: Record<string, string>;
	removeDependencies?: string[];
	include?: string[];
	removeFiles?: string[];
	agents?: string;
	replaceAgentsSection?: string;
	replaceText?: TextReplacement[];
	byUi?: Record<string, { dependencies?: Record<string, string>; agents?: string }>;
	byManaged?: Record<string, { files?: string; agents?: string }>;
	variants?: Variant[];
	conflicts?: Record<string, Record<string, string>>;
}

export const manifestOf = (language: Language, name: string, value: string): Manifest | undefined => {
	const file = path.join(templateExtras(language), name, value, "addon.json");
	return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Manifest) : undefined;
};

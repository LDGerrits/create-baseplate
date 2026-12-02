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
	/**
	 * Packages to add, pinned: npm packages for package.json in TypeScript, Wally packages for
	 * wally.toml's [dependencies] in Luau (`{ "Charm": "littensy/charm@=0.11.1" }`).
	 */
	dependencies?: Record<string, string>;
	/** Luau: Wally packages only the server loads, for wally.toml's [server-dependencies]. */
	serverDependencies?: Record<string, string>;
	/** Packages the choice replaces, from dependencies or devDependencies (by alias, in wally.toml). */
	removeDependencies?: string[];
	/**
	 * Folders of files several choices share, relative to the add-on's own folder, copied before its
	 * `files/`: `["../shared/files"]`. A variant's `files` can name a shared folder the same way.
	 */
	include?: string[];
	/** Base files or folders the choice replaces or drops. */
	removeFiles?: string[];
	/** Its section of the game's AGENTS.md, relative to its folder, when not its own `AGENTS.md`: `"../shared/AGENTS.md"`. */
	agents?: string;
	/** The heading of the AGENTS.md section its AGENTS.md replaces, instead of adding a section. */
	replaceAgentsSection?: string;
	/** Exact text to replace in the game's files. */
	replaceText?: TextReplacement[];
	/** What changes with the UI choice: `{ vide: { dependencies, agents } }`. */
	byUi?: Record<string, { dependencies?: Record<string, string>; agents?: string }>;
	/**
	 * What changes with the managed question's choice: `{ partial: { files, agents } }` copies that
	 * folder over `files/` and uses that file in place of `AGENTS.md` when Rojo manages only the code.
	 */
	byManaged?: Record<string, { files?: string; agents?: string }>;
	/**
	 * Files and edits for a combination of other questions' choices, each applied after `files/` when
	 * its `when` holds, in order: `[{ "when": "data=lapis|profilestore, ui=vide", "files": "files-vide" }]`.
	 * `when` is written as an AGENTS.md marker's condition.
	 */
	variants?: Variant[];
	/** Choices of other questions this one can't go with, and why. */
	conflicts?: Record<string, Record<string, string>>;
}

export const manifestOf = (language: Language, name: string, value: string): Manifest | undefined => {
	const file = path.join(templateExtras(language), name, value, "addon.json");
	return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Manifest) : undefined;
};

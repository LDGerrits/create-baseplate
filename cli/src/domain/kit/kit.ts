import fs from "node:fs";
import path from "node:path";
import { type GameModel, gameModel } from "../../../template/luau/base/.baseplate/tooling/hooks/game.ts";
import { SYMLINKS_FILE, templateBase, templateKit } from "../../base/template.ts";
import type { Language } from "../add-ons/language.ts";

/**
 * What a condition reads: a game's model, which `gameModel` (the template's
 * .baseplate/tooling/hooks/game.ts) makes from the project's files and its package.json. The two
 * languages' copies of that file are the same, so the CLI imports one.
 */
export type Model = GameModel;
export const modelOf = gameModel;

/**
 * What a kit entry or edit needs of the game: each key is a field of the model, written with dots
 * for a field inside another (`tools.stylua`), and the game must have that value, or one of the
 * values of a list. Every key must hold.
 */
export type Condition = Record<string, string | boolean | (string | boolean)[]>;

/** Files of the template's `base/` that belong to the kit, and when. */
export interface KitEntry {
	/** What the entry is, for messages. */
	name: string;
	/**
	 * Files and folders of `base/`, from its root, with `/`. A file takes the entry with the longest
	 * path that covers it, so an entry can switch off part of a folder another entry brings.
	 */
	paths?: string[];
	/** Tasks of `.baseplate/tooling/tasks.toml` that exist only where the condition holds. */
	tasks?: string[];
	/** Without it the entry always applies. */
	when?: Condition;
}

/** Exact text to replace in a kit file once it is written, where the condition holds. */
export interface KitEdit {
	when?: Condition;
	file: string;
	from: string;
	to: string;
}

export interface Kit {
	entries: KitEntry[];
	edits?: KitEdit[];
}

export const TASKS_FILE = ".baseplate/tooling/tasks.toml";

export const kitOf = (language: Language): Kit => JSON.parse(fs.readFileSync(templateKit(language), "utf8")) as Kit;

/** The model's value at a dotted field, undefined where the model has no such field. */
export function fieldOf(model: GameModel, field: string): unknown {
	let value: unknown = model;
	for (const part of field.split(".")) {
		if (typeof value !== "object" || value === null || !(part in value)) return undefined;
		value = (value as Record<string, unknown>)[part];
	}
	return value;
}

/** Whether the game has everything a condition asks for. No condition always holds. */
export function holds(model: GameModel, when: Condition | undefined): boolean {
	return Object.entries(when ?? {}).every(([field, wanted]) => {
		const value = fieldOf(model, field);
		return Array.isArray(wanted) ? wanted.includes(value as string | boolean) : value === wanted;
	});
}

const covers = (listed: string, file: string) => file === listed || file.startsWith(`${listed}/`);

/** Whether any entry lists the file, whatever its condition: the file is the kit's, not the starter's. */
export const isKitFile = (kit: Kit, file: string) =>
	kit.entries.some((entry) => (entry.paths ?? []).some((listed) => covers(listed, file)));

/** Whether the game's kit has the file: the entry with the longest path covering it decides. */
export function kitHas(kit: Kit, model: GameModel, file: string): boolean {
	let best: { length: number; entry: KitEntry } | undefined;
	for (const entry of kit.entries) {
		for (const listed of entry.paths ?? []) {
			if (covers(listed, file) && (best === undefined || listed.length > best.length)) {
				best = { length: listed.length, entry };
			}
		}
	}
	return best !== undefined && holds(model, best.entry.when);
}

/** The tasks the game's kit leaves out. */
export const tasksLeftOut = (kit: Kit, model: GameModel): string[] =>
	kit.entries.filter((entry) => !holds(model, entry.when)).flatMap((entry) => entry.tasks ?? []);

/** Every file and symbolic link of the language's `base/`, from its root, with `/`. */
export function baseFiles(language: Language): string[] {
	const base = templateBase(language);
	const found: string[] = [];
	for (const entry of fs.readdirSync(base, { recursive: true, withFileTypes: true })) {
		if (entry.isDirectory()) continue;
		const file = path.relative(base, path.join(entry.parentPath, entry.name)).split(path.sep).join("/");
		if (file !== SYMLINKS_FILE) found.push(file.replace(/(^|\/)_gitignore$/, "$1.gitignore"));
	}
	// npm doesn't pack symbolic links, so a built template lists them instead.
	return [...new Set([...found, ...Object.keys(baseLinks(language))])].sort();
}

/** The symbolic links of the language's `base/` and what each points to, from the root, with `/`. */
export function baseLinks(language: Language): Record<string, string> {
	const base = templateBase(language);
	const listed = path.join(base, SYMLINKS_FILE);
	if (fs.existsSync(listed)) return JSON.parse(fs.readFileSync(listed, "utf8")) as Record<string, string>;
	const links: Record<string, string> = {};
	for (const entry of fs.readdirSync(base, { recursive: true, withFileTypes: true })) {
		if (!entry.isSymbolicLink()) continue;
		const at = path.join(entry.parentPath, entry.name);
		links[path.relative(base, at).split(path.sep).join("/")] = fs.readlinkSync(at);
	}
	return links;
}

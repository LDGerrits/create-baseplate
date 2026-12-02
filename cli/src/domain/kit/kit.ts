import fs from "node:fs";
import path from "node:path";
import { type GameModel, gameModel } from "../../../template/luau/base/.baseplate/tooling/hooks/game.ts";
import { SYMLINKS_FILE, templateBase, templateKit, templateRoot } from "../../base/template.ts";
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
	/**
	 * A folder of the language's template, from its root, that holds the entry's files in place of
	 * `base/`: a variant of files the base has, such as the skills of a game whose world Studio keeps.
	 */
	from?: string;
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

/** A tool or package of base's, which a project made without a mise.toml or package.json of its own gets. */
export interface KitName {
	name: string;
	when?: Condition;
}

export interface Kit {
	entries: KitEntry[];
	edits?: KitEdit[];
	/** The tools of base's mise.toml `[tools]` that a project made without one pins; the versions stay in base. */
	tools?: KitName[];
	/**
	 * The tools of base's mise.toml that the tooling runs, at the versions it was built for: a game that pins
	 * one gets base's version on each sync, and the check fails where its pin differs.
	 */
	ownedTools?: string[];
	/** The devDependencies of base's package.json that a project made without one has; the versions stay in base. */
	packages?: KitName[];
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

/**
 * The entry that decides about a file: the one with the longest path covering it, even where its
 * condition fails (so it can switch off part of a folder another entry brings); of entries listing
 * the same path, the one whose condition holds.
 */
export function kitEntry(kit: Kit, model: GameModel, file: string): KitEntry | undefined {
	let best: { length: number; entry: KitEntry } | undefined;
	for (const entry of kit.entries) {
		for (const listed of entry.paths ?? []) {
			if (!covers(listed, file)) continue;
			const better =
				best === undefined ||
				listed.length > best.length ||
				(listed.length === best.length && !holds(model, best.entry.when) && holds(model, entry.when));
			if (better) best = { length: listed.length, entry };
		}
	}
	return best?.entry;
}

/** Whether the game's kit has the file. */
export function kitHas(kit: Kit, model: GameModel, file: string): boolean {
	const entry = kitEntry(kit, model, file);
	return entry !== undefined && holds(model, entry.when);
}

/** The tasks the game's kit leaves out. */
export function tasksLeftOut(kit: Kit, model: GameModel): string[] {
	const kept = new Set(kit.entries.filter((entry) => holds(model, entry.when)).flatMap((entry) => entry.tasks ?? []));
	return kit.entries
		.filter((entry) => !holds(model, entry.when))
		.flatMap((entry) => entry.tasks ?? [])
		.filter((task) => !kept.has(task));
}

/** The folder an entry's files are copied from: `base/`, or its `from`. */
export const kitSource = (language: Language, entry: KitEntry | undefined) =>
	entry?.from === undefined ? templateBase(language) : path.join(templateRoot(language), entry.from);

/** Every file of the folders entries take their files from, that the entry lists, from each folder's root, with `/`. */
export function variantFiles(language: Language, kit: Kit): string[] {
	const found = new Set<string>();
	for (const entry of kit.entries) {
		if (entry.from === undefined) continue;
		const folder = kitSource(language, entry);
		for (const dirent of fs.readdirSync(folder, { recursive: true, withFileTypes: true })) {
			if (dirent.isDirectory()) continue;
			const file = path.relative(folder, path.join(dirent.parentPath, dirent.name)).split(path.sep).join("/");
			if ((entry.paths ?? []).some((listed) => covers(listed, file))) found.add(file);
		}
	}
	return [...found].sort();
}

/**
 * The entries of a template folder, all the way down, but packages installed in it: a source checkout
 * where a template's own check has run holds its tooling's node_modules, which the built template doesn't.
 */
function templateEntries(base: string): fs.Dirent[] {
	const found: fs.Dirent[] = [];
	const walk = (folder: string) => {
		for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
			if (entry.name === "node_modules") continue;
			found.push(entry);
			if (entry.isDirectory()) walk(path.join(folder, entry.name));
		}
	};
	walk(base);
	return found;
}

/** Every file and symbolic link of the language's `base/`, from its root, with `/`. */
export function baseFiles(language: Language): string[] {
	const base = templateBase(language);
	const found: string[] = [];
	for (const entry of templateEntries(base)) {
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
	for (const entry of templateEntries(base)) {
		if (!entry.isSymbolicLink()) continue;
		const at = path.join(entry.parentPath, entry.name);
		links[path.relative(base, at).split(path.sep).join("/")] = fs.readlinkSync(at);
	}
	return links;
}

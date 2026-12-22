import fs from "node:fs";
import path from "node:path";
import { type GameModel, gameModel } from "../../../template/shared/.baseplate/tooling/lib/game.ts";
import { SYMLINKS_FILE, sharedKit, templateBase, templateKit, templateRoot } from "../../base/template.ts";
import type { Language } from "../add-ons/language.ts";

export type Model = GameModel;
export const modelOf = gameModel;

export type Condition = Record<string, string | boolean | (string | boolean)[]>;

export interface KitEntry {
	name: string;
	paths?: string[];
	tasks?: string[];
	from?: string;
	when?: Condition;
}

interface KitEdit {
	when?: Condition;
	file: string;
	from: string;
	/** Where the replaced text ends, when `from` is only its start. */
	through?: string;
	to: string;
}

export interface KitName {
	name: string;
	when?: Condition;
}

export interface Kit {
	entries: KitEntry[];
	edits?: KitEdit[];
	tools?: KitName[];
	ownedTools?: string[];
	packages?: KitName[];
	/** The template's symbolic links (`.claude/skills`), by path, with their targets. */
	links?: Record<string, string>;
}

export const TASKS_FILE = ".baseplate/tooling/tasks.toml";

const readKit = (file: string) => JSON.parse(fs.readFileSync(file, "utf8")) as Partial<Kit>;

export function kitOf(language: Language): Kit {
	const shared = readKit(sharedKit);
	const own = readKit(templateKit(language));
	const both = <T>(field: "entries" | "edits" | "tools" | "ownedTools" | "packages") => [
		...((shared[field] ?? []) as T[]),
		...((own[field] ?? []) as T[]),
	];
	return {
		entries: both("entries"),
		edits: both("edits"),
		tools: both("tools"),
		ownedTools: both("ownedTools"),
		packages: both("packages"),
		links: baseLinks(language),
	};
}

export function fieldOf(model: GameModel, field: string): unknown {
	let value: unknown = model;
	for (const part of field.split(".")) {
		if (typeof value !== "object" || value === null || !(part in value)) return undefined;
		value = (value as Record<string, unknown>)[part];
	}
	return value;
}

export function holds(model: GameModel, when: Condition | undefined): boolean {
	return Object.entries(when ?? {}).every(([field, wanted]) => {
		const value = fieldOf(model, field);
		return Array.isArray(wanted) ? wanted.includes(value as string | boolean) : value === wanted;
	});
}

export const covers = (listed: string, file: string) => file === listed || file.startsWith(`${listed}/`);

export const isKitFile = (kit: Kit, file: string) =>
	kit.entries.some((entry) => (entry.paths ?? []).some((listed) => covers(listed, file)));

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

export function kitHas(kit: Kit, model: GameModel, file: string): boolean {
	const entry = kitEntry(kit, model, file);
	return entry !== undefined && holds(model, entry.when);
}

export function tasksLeftOut(kit: Kit, model: GameModel): string[] {
	const kept = new Set(kit.entries.filter((entry) => holds(model, entry.when)).flatMap((entry) => entry.tasks ?? []));
	return kit.entries
		.filter((entry) => !holds(model, entry.when))
		.flatMap((entry) => entry.tasks ?? [])
		.filter((task) => !kept.has(task));
}

export const kitSource = (language: Language, entry: KitEntry | undefined) =>
	entry?.from === undefined ? templateBase(language) : path.join(templateRoot(language), entry.from);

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

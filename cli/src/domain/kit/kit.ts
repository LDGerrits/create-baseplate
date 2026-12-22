import fs from "node:fs";
import path from "node:path";
import { type GameModel, gameModel } from "../../../template/shared/.baseplate/tooling/lib/game.ts";
import { filesUnder, readIfThere } from "../../base/files.ts";
import {
	SYMLINKS_FILE,
	sharedKit,
	templateBase,
	templateFiles,
	templateKit,
	templateRoot,
} from "../../base/template.ts";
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

export function kitOf(language: Language): Kit {
	const kits = [sharedKit, templateKit(language)].map(
		(file) => JSON.parse(fs.readFileSync(file, "utf8")) as Partial<Kit>,
	);
	return {
		entries: kits.flatMap((kit) => kit.entries ?? []),
		edits: kits.flatMap((kit) => kit.edits ?? []),
		tools: kits.flatMap((kit) => kit.tools ?? []),
		ownedTools: kits.flatMap((kit) => kit.ownedTools ?? []),
		packages: kits.flatMap((kit) => kit.packages ?? []),
		links: baseLinks(language),
	};
}

/** Throws for a condition that could never hold: one on a field the model lacks, or on a value of another type. */
export function holds(model: GameModel, when: Condition | undefined): boolean {
	const met = Object.entries(when ?? {}).map(([field, wanted]) => {
		const value = field
			.split(".")
			.reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], model);
		const values = [wanted].flat();
		if (values.some((one) => typeof one !== typeof value))
			throw new Error(
				`A \`when\` of the kit asks for ${field}=${values.join("|")}, but the game's model has ${field}=${value}`,
			);
		return values.includes(value as string | boolean);
	});
	return met.every(Boolean);
}

export const covers = (listed: string, file: string) => file === listed || file.startsWith(`${listed}/`);

export const isKitFile = (kit: Kit, file: string) =>
	kit.entries.some((entry) => (entry.paths ?? []).some((listed) => covers(listed, file)));

/** The entry that brings the file: the one with the longest path covering it, if its condition holds. */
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
	return best !== undefined && holds(model, best.entry.when) ? best.entry : undefined;
}

export function tasksLeftOut(kit: Kit, model: GameModel): string[] {
	const kept = new Set(kit.entries.filter((entry) => holds(model, entry.when)).flatMap((entry) => entry.tasks ?? []));
	return kit.entries
		.filter((entry) => !holds(model, entry.when))
		.flatMap((entry) => entry.tasks ?? [])
		.filter((task) => !kept.has(task));
}

export const kitSource = (language: Language, entry: KitEntry) =>
	entry.from === undefined ? templateBase(language) : path.join(templateRoot(language), entry.from);

export const variantFiles = (language: Language, kit: Kit): string[] =>
	kit.entries.flatMap((entry) =>
		entry.from === undefined
			? []
			: filesUnder(kitSource(language, entry)).filter((file) => entry.paths?.some((listed) => covers(listed, file))),
	);

export const baseFiles = (language: Language): string[] => [
	...new Set([...templateFiles(templateBase(language)), ...Object.keys(baseLinks(language))]),
];

export function baseLinks(language: Language): Record<string, string> {
	const base = templateBase(language);
	const listed = readIfThere(path.join(base, SYMLINKS_FILE));
	if (listed !== undefined) return JSON.parse(listed) as Record<string, string>;
	const links = filesUnder(base).filter((file) => fs.lstatSync(path.join(base, file)).isSymbolicLink());
	return Object.fromEntries(links.map((file) => [file, fs.readlinkSync(path.join(base, file))]));
}

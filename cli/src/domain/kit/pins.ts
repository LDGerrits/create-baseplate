import fs from "node:fs";
import path from "node:path";
import { templateBase } from "../../base/template.ts";
import type { Language } from "../add-ons/language.ts";
import type { Files } from "../agent-files/agent-files.ts";
import { readTools, setToolVersion, splitLock, withLockBlocks } from "./mise-file.ts";

/** The versions a game's manifests pin, by file and by name: `{ "mise.toml": { "github:rojo-rbx/rojo": "7.7.1" } }`. */
export type Pins = Record<string, Record<string, string>>;

interface Manifest {
	read(text: string): Record<string, string>;
	set(text: string, name: string, version: string): string;
}

const SECTION = /^\s*\[([^\]]+)\]\s*$/;
const ENTRY = /^(\s*([\w-]+)\s*=\s*")([^"]*)(".*)$/;

/** Each `name = "value"` line of a TOML file's tables, as `table.name`, with its line number. */
function tomlEntries(text: string): { key: string; value: string; line: number }[] {
	let table = "";
	return text.split("\n").flatMap((line, i) => {
		const header = SECTION.exec(line);
		if (header?.[1] !== undefined) table = header[1].trim();
		const entry = header === null ? ENTRY.exec(line) : null;
		return entry?.[2] === undefined || entry[3] === undefined
			? []
			: [{ key: `${table}.${entry[2]}`, value: entry[3], line: i }];
	});
}

const WALLY_TABLES = new Set(["dependencies", "server-dependencies", "dev-dependencies"]);

const NPM_TABLES = ["dependencies", "devDependencies"] as const;
const PACKAGE_MANAGER = "packageManager";

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const MANIFESTS: Record<string, Manifest> = {
	"package.json": {
		read: (text) => {
			const json = JSON.parse(text) as Partial<Record<(typeof NPM_TABLES)[number], Record<string, string>>> & {
				packageManager?: unknown;
			};
			return Object.fromEntries([
				...NPM_TABLES.flatMap((table) =>
					Object.entries(json[table] ?? {}).map(([name, version]) => [`${table}.${name}`, version]),
				),
				...(typeof json.packageManager === "string" ? [[PACKAGE_MANAGER, json.packageManager]] : []),
			]);
		},
		set: (text, key, version) => {
			if (key === PACKAGE_MANAGER) return text.replace(/("packageManager"\s*:\s*")[^"]*(")/, `$1${version}$2`);
			const table = key.slice(0, key.indexOf("."));
			const name = key.slice(table.length + 1);
			const from = text.indexOf(`"${table}"`);
			if (from < 0) return text;
			const entry = new RegExp(`("${escapeRegex(name)}"\\s*:\\s*")[^"]*(")`);
			const tail = text.slice(from).replace(entry, `$1${version}$2`);
			return text.slice(0, from) + tail;
		},
	},
	"wally.toml": {
		read: (text) =>
			Object.fromEntries(
				tomlEntries(text)
					.filter(({ key }) => WALLY_TABLES.has(key.slice(0, key.lastIndexOf("."))))
					.map(({ key, value }) => [key, value]),
			),
		set: (text, name, version) => {
			const at = tomlEntries(text).find(({ key }) => key === name)?.line;
			const lines = text.split("\n");
			const line = at === undefined ? undefined : lines[at];
			if (at === undefined || line === undefined) return text;
			lines[at] = line.replace(
				ENTRY,
				(_, head: string, _name: string, _old: string, tail: string) => `${head}${version}${tail}`,
			);
			return lines.join("\n");
		},
	},
	"mise.toml": {
		read: (text) =>
			Object.fromEntries(
				readTools(text).flatMap((tool) => (tool.version === undefined ? [] : [[tool.name, tool.version]])),
			),
		set: setToolVersion,
	},
};

export const PIN_FILES = Object.keys(MANIFESTS);

/** The manifests of a folder that it has. */
export function readPinFiles(dir: string): Files {
	const files: Files = {};
	for (const file of PIN_FILES) {
		const at = path.join(dir, file);
		if (fs.existsSync(at)) files[file] = fs.readFileSync(at, "utf8");
	}
	return files;
}

/** The versions this release pins: its template's, which an empty project takes a part of. */
export const releasePins = (language: Language) => readPins(readPinFiles(templateBase(language)));

/** The lock with the release's entries for the tools that moved, so `mise install` needs no `mise lock`. */
export function relock(language: Language, lock: string, moved: string[]): string {
	const file = path.join(templateBase(language), "mise.lock");
	if (moved.length === 0 || !fs.existsSync(file)) return lock;
	const theirs = splitLock(fs.readFileSync(file, "utf8")).blocks.filter((block) => moved.includes(block.name));
	return withLockBlocks(lock, theirs);
}

export function readPins(files: Files): Pins {
	const pins: Pins = {};
	for (const [file, manifest] of Object.entries(MANIFESTS)) {
		const text = files[file];
		if (text !== undefined) pins[file] = manifest.read(text);
	}
	return pins;
}

export interface PinMoves {
	/** The manifests whose text changed. */
	files: Files;
	/** What moved to this release's version. */
	moved: string[];
	/** The mise tools that moved, to lock. */
	tools: string[];
	/** What stayed at the game's own version though this release moved it. */
	kept: string[];
	/** What to merge against next time: the release's pins of what the game still has. */
	pins: Pins;
}

/**
 * Moves each pin the game left at the version Baseplate wrote (`base`) to the release's (`theirs`), and keeps the
 * game's own: a pin it changed, a package it added, one it took out.
 */
export function movePins(base: Pins, ours: Files, theirs: Pins): PinMoves {
	const result: PinMoves = { files: {}, moved: [], tools: [], kept: [], pins: {} };
	for (const [file, manifest] of Object.entries(MANIFESTS)) {
		let text = ours[file];
		if (text === undefined) continue;
		const have = manifest.read(text);
		const recorded = base[file] ?? {};
		const record: Record<string, string> = {};
		for (const [name, release] of Object.entries(theirs[file] ?? {})) {
			const mine = have[name];
			const was = recorded[name];
			if (mine === undefined) continue;
			if (was === undefined) {
				if (mine === release) record[name] = release;
				continue;
			}
			record[name] = release;
			if (mine === release || release === was) continue;
			if (mine === was) {
				text = manifest.set(text, name, release);
				result.moved.push(`${file}: ${name} ${was} → ${release}`);
				if (file === "mise.toml") result.tools.push(name);
			} else {
				result.kept.push(`${file}: ${name} stays at your ${mine} (this release has ${release})`);
			}
		}
		if (text !== ours[file]) result.files[file] = text;
		result.pins[file] = record;
	}
	return result;
}

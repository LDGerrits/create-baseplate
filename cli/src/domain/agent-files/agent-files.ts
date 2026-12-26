import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { filesUnder, readIfThere } from "../../base/files.ts";
import { jsonText } from "../../base/json-text.ts";
import { DOCS_DIR } from "../../base/template.ts";
import type { Language } from "../add-ons/language.ts";
import { readOrigin } from "../game/origin.ts";
import { makeLink } from "../kit/compose.ts";
import { covers, type Kit, kitOf } from "../kit/kit.ts";
import { type Pins, readPinFiles, readPins } from "../kit/pins.ts";

export type Files = Record<string, string>;

export const TOOLING_DIR = ".baseplate/tooling";

/** A file as it is compared and merged: the kit's have LF, which a checkout may turn into CRLF. */
const readText = (file: string) => fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n");

export function readTooling(dir: string): { files: Files; executable: Set<string> } {
	const found = { files: {} as Files, executable: new Set<string>() };
	const root = path.join(dir, TOOLING_DIR);
	for (const file of fs.existsSync(root) ? filesUnder(root) : []) {
		const at = path.join(root, file);
		if (!fs.statSync(at).isFile()) continue;
		found.files[`${TOOLING_DIR}/${file}`] = readText(at);
		if ((fs.statSync(at).mode & 0o111) !== 0) found.executable.add(`${TOOLING_DIR}/${file}`);
	}
	return found;
}

export const sameTooling = (a: Files, b: Files) =>
	Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([file, text]) => b[file] === text);

export function writeTooling(dir: string, tooling: { files: Files; executable: Set<string> }) {
	const root = path.join(dir, TOOLING_DIR);
	const clear = (folder: string) => {
		if (!fs.existsSync(folder)) return;
		for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
			if (entry.name === "node_modules") continue;
			const at = path.join(folder, entry.name);
			if (entry.isDirectory()) {
				clear(at);
				if (fs.readdirSync(at).length === 0) fs.rmdirSync(at);
			} else fs.rmSync(at, { force: true });
		}
	};
	clear(root);
	const groups = path.join(root, "packages");
	for (const group of fs.existsSync(groups) ? fs.readdirSync(groups) : []) {
		if (!(`${TOOLING_DIR}/packages/${group}/package.json` in tooling.files)) {
			fs.rmSync(path.join(groups, group), { recursive: true, force: true });
		}
	}
	for (const [file, text] of Object.entries(tooling.files)) {
		const at = path.join(dir, file);
		fs.mkdirSync(path.dirname(at), { recursive: true });
		fs.writeFileSync(at, text);
		if (tooling.executable.has(file)) fs.chmodSync(at, 0o755);
	}
}

export const BASE_FILE = ".baseplate/agent-files.json";
export const CLASH_SUFFIX = ".baseplate-new";

export interface Base {
	version: string;
	files: Files;
	/** The versions Baseplate pinned in the game's manifests, which a sync moves where the game left them. */
	pins?: Pins;
}

export interface AgentFiles {
	files: Files;
	/** What waits beside a file to be merged into it (`<file>.baseplate-new`), by file. */
	clashes: Files;
	executable: Set<string>;
	/** The kit's links there, in whatever form. */
	links: string[];
}

/** AGENTS.md is composed from sections, so no kit.json path names it. */
const COMPOSED_FILES = ["AGENTS.md"];

/**
 * What an upgrade three-way merges: the kit's paths, which kit.json lists, and AGENTS.md. The tooling is
 * replaced whole, so it isn't one.
 */
export function syncRoots(kit: Kit): string[] {
	return [...new Set([...COMPOSED_FILES, ...kit.entries.flatMap((entry) => entry.paths ?? [])])].filter(
		(root) => !covers(TOOLING_DIR, root),
	);
}

const isLink = (kit: Kit, file: string) => Object.keys(kit.links ?? {}).some((link) => covers(link, file));

/** A link is kept apart (`keepLinks`): what it points to is synced, and on Windows it may be a copy, or git's file. */
export function isSynced(kit: Kit, file: string): boolean {
	if (isLink(kit, file)) return false;
	if (COMPOSED_FILES.includes(file)) return true;
	if (covers(TOOLING_DIR, file)) return false;
	return kit.entries.some((entry) => (entry.paths ?? []).some((listed) => covers(listed, file)));
}

/** Git LFS's own hook, which `git lfs install` wrote where Baseplate has one that runs it too. */
const isLfsHook = (file: string, at: string) =>
	file === ".githooks/pre-push" &&
	readText(at).trimEnd().endsWith('git lfs pre-push "$@"') &&
	!readText(at).includes("mise");

/** `recorded` are files an earlier version synced and may since have dropped from the kit, read for the removal. */
export function readAgentFiles(dir: string, kit: Kit, recorded: string[] = []): AgentFiles {
	const found: AgentFiles = { files: {}, clashes: {}, executable: new Set(), links: [] };
	for (const link of Object.keys(kit.links ?? {})) {
		if (fs.lstatSync(path.join(dir, link), { throwIfNoEntry: false }) !== undefined) found.links.push(link);
	}
	const visit = (relative: string) => {
		if (isLink(kit, relative)) return;
		const at = path.join(dir, relative);
		const stat = fs.lstatSync(at, { throwIfNoEntry: false });
		if (stat?.isDirectory()) {
			for (const entry of fs.readdirSync(at)) visit(`${relative}/${entry}`);
		} else if (stat?.isFile()) {
			const clashed = relative.endsWith(CLASH_SUFFIX) ? relative.slice(0, -CLASH_SUFFIX.length) : undefined;
			if (clashed !== undefined) {
				if (isSynced(kit, clashed)) found.clashes[clashed] = readText(at);
			} else if (isSynced(kit, relative) && !isLfsHook(relative, at)) {
				found.files[relative] = readText(at);
				if ((stat.mode & 0o111) !== 0) found.executable.add(relative);
			}
		}
	};
	for (const root of syncRoots(kit)) {
		visit(root);
		visit(root + CLASH_SUFFIX);
	}
	for (const file of recorded) {
		if (
			!(file in found.files) &&
			!isLink(kit, file) &&
			fs.lstatSync(path.join(dir, file), { throwIfNoEntry: false })?.isFile()
		) {
			found.files[file] = readText(path.join(dir, file));
			if ((fs.statSync(path.join(dir, file)).mode & 0o111) !== 0) found.executable.add(file);
		}
	}
	return found;
}

export function readBase(dir: string): Base | undefined {
	const text = readIfThere(path.join(dir, BASE_FILE));
	return text === undefined ? undefined : (JSON.parse(text) as Base);
}

export function writeBase(dir: string, base: Base) {
	const sorted = Object.fromEntries(Object.entries(base.files).sort(([a], [b]) => (a < b ? -1 : 1)));
	fs.mkdirSync(path.join(dir, path.dirname(BASE_FILE)), { recursive: true });
	fs.writeFileSync(path.join(dir, BASE_FILE), jsonText({ ...base, files: sorted }));
	// ripgrep, and the agent tools built on it, skip what .ignore names.
	fs.writeFileSync(
		path.join(dir, path.dirname(BASE_FILE), ".ignore"),
		`# What create-baseplate upgrade merges against, and this version's docs (\`mise run doc\` reads them);\n# not for searching.\n${path.basename(BASE_FILE)}\ndocs/\n`,
	);
	const docs = path.join(dir, path.dirname(BASE_FILE), "docs");
	if (fs.existsSync(DOCS_DIR)) {
		fs.rmSync(docs, { recursive: true, force: true });
		copyDocs(DOCS_DIR, docs, readOrigin(dir)?.language);
	}
}

interface DocTopic {
	topic: string;
	languages?: string[];
}

/** A game's docs: the pages that apply in a game of its language, and links to the others point to the website. */
export function copyDocs(from: string, to: string, language: string | undefined) {
	fs.mkdirSync(to, { recursive: true });
	const index = JSON.parse(fs.readFileSync(path.join(from, "topics.json"), "utf8")) as {
		url: string | null;
		topics: DocTopic[];
	};
	const kept = index.topics.filter(
		(topic) => language === undefined || (topic.languages ?? [language]).includes(language),
	);
	const names = new Set(kept.map((topic) => topic.topic));
	for (const { topic } of kept) {
		const text = fs.readFileSync(path.join(from, `${topic}.md`), "utf8");
		const linked = text.replace(/ \(create-baseplate doc ([\w-]+)\)/g, (whole, name: string) =>
			names.has(name) ? whole : index.url === null ? "" : ` (${index.url.replace(/\/$/, "")}/${name}/)`,
		);
		fs.writeFileSync(path.join(to, `${topic}.md`), linked);
	}
	const topics = kept.map(({ languages: _languages, ...rest }) => rest);
	fs.writeFileSync(path.join(to, "topics.json"), jsonText({ ...index, topics }));
}

interface Merged {
	text: string;
	/** Both changed the same lines, which conflict markers in the text hold. */
	clash: boolean;
}

export function mergeText(ours: string, base: string, theirs: string): Merged {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-merge-"));
	try {
		const write = (name: string, text: string) => {
			fs.writeFileSync(path.join(dir, name), text);
			return path.join(dir, name);
		};
		const labels = ["yours", "Baseplate's before", "Baseplate's now"].flatMap((label) => ["-L", label]);
		const files = [write("ours", ours), write("base", base), write("theirs", theirs)];
		const run = spawnSync("git", ["merge-file", "-p", "--diff3", ...labels, ...files], { encoding: "utf8" });
		if (run.error !== undefined) throw run.error;
		// It merges no binary files, which one saved as UTF-16 is to it.
		if (run.status === null || run.status > 127) return { text: theirs, clash: true };
		return { text: run.stdout, clash: run.status > 0 };
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

/** With a clash all is written, and a person has files to merge. */
export type Synced = "done" | "clash" | "failed";

export interface SyncPlan {
	write: Files;
	remove: string[];
	/** Files this version dropped that the game changed, so they stay as its own. */
	kept: string[];
	conflicts: string[];
	base: Files;
}

/** A project that did without Baseplate's file has none of its lines; short ones, such as a heading, any file can have. */
const leftOut = (ours: string, base: string) => {
	const lines = base.split("\n").filter((line) => line.trim().length > 20);
	return lines.length > 0 && !lines.some((line) => ours.includes(line.trim()));
};

/** `waiting` is what an earlier sync or adoption left beside a file, which later changes go into until it's gone. */
export function planSync(
	base: Files,
	ours: Files,
	theirs: Files,
	merge: (ours: string, base: string, theirs: string) => Merged,
	waiting: Files = {},
): SyncPlan {
	const plan: SyncPlan = { write: {}, remove: [], kept: [], conflicts: [], base: {} };
	const clash = (file: string, text: string) => {
		if (waiting[file] !== text) plan.write[file + CLASH_SUFFIX] = text;
		plan.conflicts.push(file);
	};
	for (const file of [...new Set([base, ours, theirs, waiting].flatMap(Object.keys))].sort()) {
		const [b, o, t, w] = [base[file], ours[file], theirs[file], waiting[file]];
		if (w !== undefined && (t === undefined || o === t)) plan.remove.push(file + CLASH_SUFFIX);
		if (t === undefined) {
			if (o !== undefined && o === b) plan.remove.push(file);
			else if (o !== undefined && b !== undefined) plan.kept.push(file);
			continue;
		}
		plan.base[file] = t;
		if (o === t) continue;
		if (w !== undefined && b !== undefined) {
			// Git undoes an upgrade but leaves its untracked merge, which then has this version's changes already.
			clash(file, w === merge(o ?? "", b, t).text ? w : merge(w, b, t).text);
		} else if (w !== undefined) clash(file, t);
		else if (o === undefined) {
			if (b === undefined) plan.write[file] = t;
		} else if (b === undefined) clash(file, t);
		else if (o === b) plan.write[file] = t;
		else if (t !== b && !leftOut(o, b)) {
			const merged = merge(o, b, t);
			if (merged.clash) clash(file, merged.text);
			else if (merged.text !== o) plan.write[file] = merged.text;
		}
	}
	return plan;
}

export const planChanges = (plan: SyncPlan, before: Files) =>
	Object.keys(plan.write).length > 0 ||
	plan.remove.length > 0 ||
	JSON.stringify(Object.entries(plan.base).sort()) !== JSON.stringify(Object.entries(before).sort());

export function applyPlan(dir: string, plan: SyncPlan, executable: Set<string>) {
	for (const [file, text] of Object.entries(plan.write)) {
		const at = path.join(dir, file);
		const own = file.endsWith(CLASH_SUFFIX) ? at.slice(0, -CLASH_SUFFIX.length) : at;
		const crlf = readIfThere(own)?.includes("\r\n") === true;
		fs.mkdirSync(path.dirname(at), { recursive: true });
		fs.writeFileSync(at, crlf ? text.replaceAll("\n", "\r\n") : text);
		if (executable.has(file)) fs.chmodSync(at, 0o755);
	}
	for (const file of plan.remove) removeFile(dir, file);
}

function removeFile(dir: string, file: string) {
	fs.rmSync(path.join(dir, file));
	for (let folder = path.dirname(file); folder !== "."; folder = path.dirname(folder)) {
		const at = path.join(dir, folder);
		if (fs.readdirSync(at).length > 0) break;
		fs.rmdirSync(at);
	}
}

/**
 * Puts back each of the kit's links that is gone. A file in its place is git's, from a clone without links, which
 * `mise run install` makes a link again. A folder is the copy Windows made without the right to make links, or the
 * project's own: only what is in it as `before` had it follows the file it copied. Gives the copies with edits.
 */
export function keepLinks(dir: string, kit: Kit, wanted: string[], before: Files[]): string[] {
	const edited: string[] = [];
	for (const link of wanted) {
		const target = kit.links?.[link];
		const stat = fs.lstatSync(path.join(dir, link), { throwIfNoEntry: false });
		if (target === undefined) continue;
		if (stat === undefined) makeLink(path.join(dir, link), target);
		if (stat?.isDirectory() !== true) continue;
		const source = path.posix.join(path.posix.dirname(link), target);
		const read = (folder: string, file: string) => readText(path.join(dir, folder, file));
		const filesIn = (folder: string) =>
			filesUnder(path.join(dir, folder)).filter((file) => fs.lstatSync(path.join(dir, folder, file)).isFile());
		const copies = filesIn(link).filter((file) =>
			before.some((files) => files[`${source}/${file}`] === read(link, file)),
		);
		if (copies.length === 0) continue;
		const sources = filesIn(source);
		for (const file of sources) {
			const at = path.join(dir, link, file);
			if (copies.includes(file) || !fs.existsSync(at)) fs.cpSync(path.join(dir, source, file), at);
			else if (read(link, file) !== read(source, file)) edited.push(`${link}/${file}`);
		}
		for (const file of copies) if (!sources.includes(file)) removeFile(dir, `${link}/${file}`);
	}
	return edited;
}

export function recordAgentFiles(dir: string, language: Language, version: string) {
	writeBase(dir, { version, files: readAgentFiles(dir, kitOf(language)).files, pins: readPins(readPinFiles(dir)) });
}

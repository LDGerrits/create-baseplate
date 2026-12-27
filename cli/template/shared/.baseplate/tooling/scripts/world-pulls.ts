// What each place on Roblox looked like when it was last pulled into world/, so the next pull knows what changed
// there since (world-pull.ts). `.baseplate/pulls/<place ID>/files` lists the files syncback made of it, each by
// its git blob ID; git's history has nearly all of them, and one that world/ never held is kept beside the list.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gitEnv } from "../lib/spawn.ts";
import { equal, isObject, type Json } from "./world-merge.ts";

export const PULLS = ".baseplate/pulls";

/** The files a pull made of a place, by their path from the game's root. */
export type Pulled = Map<string, Buffer>;

export interface Known {
	dir: string;
	/** The place's folder in the game: `.`, or `projects/<name>`. */
	into: string;
	blobs: Map<string, string>;
}

/** The ID git gives a file, also where a checkout wrote its text with Windows' line endings. */
export function blobId(file: Buffer): string {
	const content = file.includes(0) ? file : Buffer.from(file.toString("latin1").replaceAll("\r\n", "\n"), "latin1");
	return createHash("sha1").update(`blob ${content.length}\0`).update(content).digest("hex");
}

export function readPull(root: string, id: string): Known | undefined {
	const dir = path.join(root, PULLS, id);
	if (!fs.existsSync(path.join(dir, "files"))) return undefined;
	const [into = ".", ...lines] = fs.readFileSync(path.join(dir, "files"), "utf8").trimEnd().split(/\r?\n/);
	const blobs = new Map(
		lines.map((line) => {
			const [blob = "", file = ""] = line.split("\t");
			return [file, blob];
		}),
	);
	return { dir, into, blobs };
}

/** The places pulled before into one of the game's places. */
export function sourcesOf(root: string, into: string): string[] {
	const dir = path.join(root, PULLS);
	if (!fs.existsSync(dir)) return [];
	return fs
		.readdirSync(dir)
		.filter((id) => readPull(root, id)?.into === into)
		.sort();
}

/** The places pulled before, into any of the game's places. */
export function allPulls(root: string): Map<string, Known> {
	const dir = path.join(root, PULLS);
	const ids = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
	return new Map(ids.flatMap((id) => [readPull(root, id)].flatMap((known) => (known ? [[id, known] as const] : []))));
}

export function forget(root: string, id: string): boolean {
	const known = readPull(root, id);
	if (known !== undefined) fs.rmSync(known.dir, { recursive: true });
	return known !== undefined;
}

/** Records a place as pulled, once world/ holds the result: git will have what world/ holds. */
export function remember(root: string, id: string, into: string, pulled: Pulled) {
	const dir = path.join(root, PULLS, id);
	fs.rmSync(dir, { recursive: true, force: true });
	fs.mkdirSync(dir, { recursive: true });
	const lines = [...pulled].map(([file, content]) => {
		const target = path.join(root, file);
		const held = fs.existsSync(target) ? fs.readFileSync(target) : undefined;
		if (held !== undefined && equal(held, content, file)) content = held;
		const blob = blobId(content);
		// Settings are merged by key, for which the base has to be there even if world/'s copy is put back.
		if (held !== content || file.endsWith(".project.json")) fs.writeFileSync(path.join(dir, blob), content);
		return `${blob}\t${file}`;
	});
	fs.writeFileSync(path.join(dir, "files"), `${[into, ...lines.sort()].join("\n")}\n`);
}

function write(file: string, content: Buffer | string) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, content);
}

/** Only the keys that `theirs` has too. */
function shared(ours: Json, theirs: Json): Json {
	if (!isObject(ours) || !isObject(theirs)) return ours;
	return Object.fromEntries(
		Object.entries(ours)
			.filter(([key]) => key in theirs)
			.map(([key, value]) => [key, shared(value, theirs[key])]),
	);
}

/**
 * The base for a place seen for the first time: what both sides have, as it is here. So the place's version of
 * it wins, and what only this side has, also among a service's settings, wasn't deleted there.
 */
export function baseOfFirst(ours: Map<string, Buffer>, theirs: Map<string, Buffer>, into: string) {
	for (const [name, content] of ours) {
		const other = theirs.get(name);
		if (other === undefined) continue;
		const both = name.endsWith(".project.json")
			? JSON.stringify(shared(JSON.parse(content.toString("utf8")), JSON.parse(other.toString("utf8"))))
			: content;
		write(path.join(into, name), both);
	}
}

/** The base for a place pulled before: its files as they were then. */
export function writeBase(input: {
	known: Known;
	ours: Map<string, Buffer>;
	theirs: Map<string, Buffer>;
	/** A file's path from the game's root. */
	nameOf: (name: string) => string;
	into: string;
}) {
	const { known, ours, theirs } = input;
	for (const name of new Set([...ours.keys(), ...theirs.keys()])) {
		const blob = known.blobs.get(input.nameOf(name));
		if (blob === undefined) continue;
		const sides = [ours.get(name), theirs.get(name)];
		const held = sides.find((side) => side !== undefined && blobId(side) === blob);
		const content = held ?? contentOf(known, blob);
		// Without its text (a shallow clone), it only has to differ from the side that is left. Two sides that both
		// differ get no base at all, which is a conflict.
		if (content !== undefined) write(path.join(input.into, name), content);
		else if (sides.includes(undefined)) write(path.join(input.into, name), "changed since");
	}
}

function contentOf(known: Known, blob: string): Buffer | undefined {
	const kept = path.join(known.dir, blob);
	if (fs.existsSync(kept)) return fs.readFileSync(kept);
	const shown = spawnSync("git", ["cat-file", "blob", blob], {
		cwd: known.dir,
		env: gitEnv(),
		maxBuffer: 256 * 1024 * 1024,
	});
	return shown.status === 0 ? shown.stdout : undefined;
}

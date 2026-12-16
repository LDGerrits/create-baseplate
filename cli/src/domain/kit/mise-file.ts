/** Reading and editing a mise.toml's `[tools]` and `_.path` and a mise.lock, by text, so comments and layout stay. */
import {
	type ToolEntry,
	toolEntry,
	withoutComment,
} from "../../../template/shared/.baseplate/tooling/lib/tool-pins.ts";

export type MiseTool = ToolEntry;

const TABLE = /^\s*\[.*\]\s*$/;

/** The line numbers of `[tools]`'s body: from after its header to before the next table. */
function toolsBody(lines: string[]): { from: number; to: number } | undefined {
	const header = lines.findIndex((line) => line.trim() === "[tools]");
	if (header < 0) return undefined;
	const next = lines.findIndex((line, i) => i > header && TABLE.test(line));
	return { from: header + 1, to: next < 0 ? lines.length : next };
}

const toolAt = (line: string): MiseTool | undefined => (line.trimStart().startsWith("#") ? undefined : toolEntry(line));

export function readTools(mise: string): MiseTool[] {
	const lines = mise.split("\n");
	const body = toolsBody(lines);
	if (body === undefined) return [];
	return lines.slice(body.from, body.to).flatMap((line) => toolAt(line) ?? []);
}

function editTools(mise: string, edit: (lines: string[], body: { from: number; to: number }) => string[]): string {
	const lines = mise.split("\n");
	const body = toolsBody(lines);
	return body === undefined ? mise : edit(lines, body).join("\n");
}

/** Sets the version of a pinned tool, in `"1.2.3"` or in a table's `version = "1.2.3"`. */
export function setToolVersion(mise: string, name: string, version: string): string {
	return editTools(mise, (lines, body) =>
		lines.map((line, i) => {
			const tool = i >= body.from && i < body.to ? toolAt(line) : undefined;
			if (tool?.name !== name || tool.version === undefined) return line;
			const value = tool.value.replace(/("|\bversion\s*=\s*")[^"]*"/, `$1${version}"`);
			return line.slice(0, line.indexOf(tool.value)) + value + line.slice(line.indexOf(tool.value) + tool.value.length);
		}),
	);
}

/** Replaces what follows a tool's `=`. */
export function replaceToolValue(mise: string, name: string, value: string): string {
	return editTools(mise, (lines, body) =>
		lines.map((line, i) => {
			const tool = i >= body.from && i < body.to ? toolAt(line) : undefined;
			return tool?.name === name ? `${tool.key} = ${value}${line.slice(withoutComment(line).length)}` : line;
		}),
	);
}

/** Adds lines (each ending in a newline, comments above a tool included) after the last of `[tools]`'s. */
export function addTools(mise: string, text: string): string {
	return editTools(mise, (lines, body) => {
		let end = body.to;
		while (end > body.from && (lines[end - 1] ?? "").trim() === "") end--;
		return [...lines.slice(0, end), ...text.replace(/\n$/, "").split("\n"), ...lines.slice(end)];
	});
}

/** Takes a tool out, with the comment lines directly above it. */
export function removeTool(mise: string, name: string): string {
	return editTools(mise, (lines, body) => {
		const at = lines.findIndex((line, i) => i >= body.from && i < body.to && toolAt(line)?.name === name);
		if (at < 0) return lines;
		let from = at;
		while (from > body.from && (lines[from - 1] ?? "").trimStart().startsWith("#")) from--;
		return [...lines.slice(0, from), ...lines.slice(at + 1)];
	});
}

/** A tool's line with the comment lines directly above it, as a text to `addTools`. */
export function toolBlock(mise: string, name: string): string | undefined {
	const lines = mise.split("\n");
	const body = toolsBody(lines);
	if (body === undefined) return undefined;
	const at = lines.findIndex((line, i) => i >= body.from && i < body.to && toolAt(line)?.name === name);
	if (at < 0) return undefined;
	let from = at;
	while (from > body.from && (lines[from - 1] ?? "").trimStart().startsWith("#")) from--;
	return `${lines.slice(from, at + 1).join("\n")}\n`;
}

/** The same file with only the wanted tools in `[tools]`, and neither comments nor blank lines among them. */
export function onlyTools(mise: string, wanted: Set<string>): string {
	return editTools(mise, (lines, body) => [
		...lines.slice(0, body.from),
		...lines.slice(body.from, body.to).filter((line) => wanted.has(toolAt(line)?.name ?? "")),
		...(body.to < lines.length ? [""] : []),
		...lines.slice(body.to),
	]);
}

/** A project's mise.toml and mise.lock as text; no lock when the project has none. */
export interface MiseFiles {
	mise: string;
	lock: string | undefined;
}

const PATH = /^(_\.path\s*=\s*)\[([^\]]*)\]/m;

/** `_.path`'s entries, each as written, in either quotes, and as read. */
function pathList(mise: string) {
	const list = PATH.exec(mise);
	if (list?.[1] === undefined || list[2] === undefined) return undefined;
	const entries = [...list[2].matchAll(/"([^"]*)"|'([^']*)'/g)].map((match) => ({
		text: match[0],
		value: match[1] ?? match[2] ?? "",
	}));
	const write = (kept: { text: string }[]) =>
		mise.replace(list[0], `${list[1]}[\n${kept.map((entry) => `\t${entry.text},\n`).join("")}]`);
	return { entries, comments: list[2].includes("#"), write };
}

export const pathEntries = (mise: string): string[] | undefined => pathList(mise)?.entries.map((entry) => entry.value);

/** `_.path` with the entries it lacks added; undefined when it has them all, isn't a list, or has comments to keep. */
export function withPathEntries(mise: string, wanted: string[]): string | undefined {
	const list = pathList(mise);
	if (list === undefined || list.comments) return undefined;
	const missing = wanted.filter((entry) => !list.entries.some((one) => one.value === entry));
	if (missing.length === 0) return undefined;
	return list.write([...list.entries, ...missing.map((entry) => ({ text: JSON.stringify(entry) }))]);
}

/** `_.path` without the entries `drop` names; as it was when it has none of them, isn't a list or has comments. */
export function withoutPathEntries(mise: string, drop: (entry: string) => boolean): string {
	const list = pathList(mise);
	if (list === undefined || list.comments || !list.entries.some((entry) => drop(entry.value))) return mise;
	return list.write(list.entries.filter((entry) => !drop(entry.value)));
}

export interface LockBlock {
	name: string;
	text: string;
}

const BLOCK = /^\[\[tools\.(?:"([^"]+)"|([\w:.-]+))\]\]/;

export function splitLock(lock: string): { head: string; blocks: LockBlock[] } {
	const [head = "", ...blocks] = lock.split(/\n(?=\[\[tools\.)/);
	return {
		head,
		blocks: blocks.map((text) => {
			const header = BLOCK.exec(text);
			return { name: header?.[1] ?? header?.[2] ?? "", text };
		}),
	};
}

/** Every tool the lock has a block for, the first included when the lock has no head. */
export const lockedNames = (lock: string) =>
	new Set(lock.split(/\n(?=\[\[tools\.)/).flatMap((part) => BLOCK.exec(part)?.slice(1).find(Boolean) ?? []));

const whole = (text: string) => text.replace(/\n*$/, "\n");

/** The lock with these tools' blocks in it: each replaces the lock's block of the name, or goes in name order. */
export function withLockBlocks(lock: string, wanted: LockBlock[]): string {
	if (wanted.length === 0) return lock;
	const { head, blocks } = splitLock(lock);
	const all = blocks.map((block) => ({ name: block.name, text: whole(block.text) }));
	for (const block of wanted) {
		const at = all.findIndex((one) => one.name === block.name);
		if (at >= 0) all[at] = { name: block.name, text: whole(block.text) };
		else {
			const after = all.findIndex((one) => one.name > block.name);
			all.splice(after < 0 ? all.length : after, 0, { name: block.name, text: whole(block.text) });
		}
	}
	return [whole(head), ...all.map((block) => block.text)].join("\n");
}

/** The lock cut to the named tools' blocks. */
export function lockOnly(lock: string, names: Set<string>): string {
	const { head, blocks } = splitLock(lock);
	return [head, ...blocks.filter((block) => names.has(block.name)).map((block) => block.text)].join("\n");
}

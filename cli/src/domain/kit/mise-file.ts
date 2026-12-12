/** Reading and editing a mise.toml's `[tools]` and `_.path` and a mise.lock, by text, so comments and layout stay. */

export interface MiseTool {
	/** The tool's name as mise knows it: `github:rojo-rbx/rojo`. */
	name: string;
	/** The name as written in the file, quoted where it needs it. */
	key: string;
	/** What follows the `=`: `"7.7.1"` or `{ version = "7.7.1", exe = "rojo" }`. */
	value: string;
	version: string | undefined;
}

const TABLE = /^\s*\[.*\]\s*$/;
const TOOL = /^\s*("([^"]+)"|[\w:.-]+)\s*=\s*(.+?)\s*$/;

const versionOf = (value: string) => /^"([^"]*)"$|\bversion\s*=\s*"([^"]*)"/.exec(value)?.slice(1).find(Boolean);

/** The line numbers of `[tools]`'s body: from after its header to before the next table. */
function toolsBody(lines: string[]): { from: number; to: number } | undefined {
	const header = lines.findIndex((line) => line.trim() === "[tools]");
	if (header < 0) return undefined;
	const next = lines.findIndex((line, i) => i > header && TABLE.test(line));
	return { from: header + 1, to: next < 0 ? lines.length : next };
}

function toolAt(line: string): MiseTool | undefined {
	if (line.trimStart().startsWith("#")) return undefined;
	const match = TOOL.exec(line);
	if (match?.[1] === undefined || match[3] === undefined) return undefined;
	return { name: match[2] ?? match[1], key: match[1], value: match[3], version: versionOf(match[3]) };
}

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
			return tool?.name === name ? `${tool.key} = ${value}` : line;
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

export function pathEntries(mise: string): string[] | undefined {
	const list = PATH.exec(mise)?.[2];
	return list === undefined ? undefined : [...list.matchAll(/"([^"]*)"/g)].map((match) => match[1] ?? "");
}

/** `_.path` with the entries it lacks added; undefined when it has them all, isn't a list, or has comments to keep. */
export function withPathEntries(mise: string, wanted: string[]): string | undefined {
	const list = PATH.exec(mise);
	const entries = pathEntries(mise);
	if (list?.[1] === undefined || entries === undefined || list[2]?.includes("#")) return undefined;
	const missing = wanted.filter((entry) => !entries.includes(entry));
	if (missing.length === 0) return undefined;
	return mise.replace(list[0], `${list[1]}[\n${[...entries, ...missing].map((entry) => `\t"${entry}",\n`).join("")}]`);
}

/** `_.path` without the entries `drop` names; as it was when it isn't a list or has comments. */
export function withoutPathEntries(mise: string, drop: (entry: string) => boolean): string {
	const list = PATH.exec(mise);
	const entries = pathEntries(mise);
	if (list?.[1] === undefined || entries === undefined || list[2]?.includes("#")) return mise;
	return mise.replace(
		list[0],
		`${list[1]}[\n${entries
			.filter((entry) => !drop(entry))
			.map((entry) => `\t"${entry}",\n`)
			.join("")}]`,
	);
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

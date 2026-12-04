import fs from "node:fs";
import path from "node:path";

/**
 * Moving the starter's code from Rogen's layout, where an area's folder holds its sides
 * (`src/ui/client/Coins.luau`), to Rojo's standard one, the side first (`src/client/ui/Coins.luau`):
 * where a file goes, the move itself, and what a move changes in the files that import one another.
 */

export const SIDES = ["server", "client", "shared"];

/** Where a file of `src/` goes: its first side folder comes first; a file already in one, or in none, stays. */
export function sideFirstPath(file: string): string {
	const parts = file.split("/");
	const side = parts.findIndex((part, index) => SIDES.includes(part) && index < parts.length - 1);
	if (side <= 0) return file;
	return [parts[side] as string, ...parts.slice(0, side), ...parts.slice(side + 1)].join("/");
}

const files = (dir: string): string[] =>
	fs.readdirSync(dir, { recursive: true, withFileTypes: true }).flatMap((entry) => {
		if (!entry.isFile()) return [];
		return [path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join("/")];
	});

/**
 * Moves every file under `<dir>/src` to its place in the Rojo layout and removes the folders that
 * empties. Returns where each file went, both from `dir`, with `/`.
 */
export function moveSources(dir: string): Map<string, string> {
	const src = path.join(dir, "src");
	const moves = new Map<string, string>();
	if (!fs.existsSync(src)) return moves;
	const planned = files(src).map((file) => [file, sideFirstPath(file)] as const);
	for (const [from, to] of planned) if (from !== to) moves.set(`src/${from}`, `src/${to}`);
	// Two passes, through a folder beside src, so no file lands where one still waits to move.
	const staging = path.join(dir, ".sides-first");
	for (const [from, to] of planned) {
		fs.mkdirSync(path.dirname(path.join(staging, to)), { recursive: true });
		fs.renameSync(path.join(src, from), path.join(staging, to));
	}
	fs.rmSync(src, { recursive: true, force: true });
	fs.renameSync(staging, src);
	return moves;
}

function outside(base: string): string | undefined {
	if (!base.startsWith("src/")) return undefined;
	const moved = `src/${sideFirstPath(base.slice("src/".length))}`;
	return moved === base ? undefined : moved;
}

const SPECIFIER = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])(\.{1,2}(?:\/[^"']*)?)\2/g;
const TARGETS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

/**
 * Rewrites the relative imports of the TypeScript files: each names the file it imports by its old
 * place, and has to name the same file at its new one, from its own.
 */
export function rewriteImports(dir: string, moves: Map<string, string>) {
	const old = new Set(moves.keys());
	const movedFrom = new Map([...moves].map(([from, to]) => [to, from]));
	const all = fs.existsSync(path.join(dir, "src")) ? files(path.join(dir, "src")).map((file) => `src/${file}`) : [];
	for (const to of all) {
		const from = movedFrom.get(to) ?? to;
		if (!/\.tsx?$/.test(to)) continue;
		const file = path.join(dir, to);
		const text = fs.readFileSync(file, "utf8");
		const next = text.replace(SPECIFIER, (whole, lead: string, quote: string, specifier: string) => {
			const base = path.posix.join(path.posix.dirname(from), specifier);
			const suffix = TARGETS.find((candidate) => old.has(`${base}${candidate}`));
			// A file that isn't among the moved ones (the starter's, when only the corpus moves) goes where its
			// folder does, or stays, where it already sits side first.
			const kept =
				suffix === undefined
					? (outside(base) ?? base)
					: (moves.get(`${base}${suffix}`) as string).slice(0, -suffix.length || undefined);
			const relative = path.posix.relative(path.posix.dirname(to), kept);
			return `${lead}${quote}${relative.startsWith(".") ? relative : `./${relative}`}${quote}`;
		});
		if (next !== text) fs.writeFileSync(file, next);
	}
}

import fs from "node:fs";
import path from "node:path";

export const SIDES = ["server", "client", "shared"];

// The startup and wiring feature sits at the root of each side, not in a folder of its own there.
const ROOT_AREA = "app";

export function sideFirstPath(file: string): string {
	const parts = file.split("/");
	const side = parts.findIndex((part, index) => SIDES.includes(part) && index < parts.length - 1);
	if (side <= 0) return file;
	const areas = parts.slice(0, side).filter((part, index) => index > 0 || part !== ROOT_AREA);
	return [parts[side] as string, ...areas, ...parts.slice(side + 1)].join("/");
}

const files = (dir: string): string[] =>
	fs.readdirSync(dir, { recursive: true, withFileTypes: true }).flatMap((entry) => {
		if (!entry.isFile()) return [];
		return [path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join("/")];
	});

export function moveSources(dir: string): Map<string, string> {
	const src = path.join(dir, "src");
	const moves = new Map<string, string>();
	if (!fs.existsSync(src)) return moves;
	const planned = files(src).map((file) => [file, sideFirstPath(file)] as const);
	for (const [from, to] of planned) if (from !== to) moves.set(`src/${from}`, `src/${to}`);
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

// A file that leaves the app folder is one level closer to its side's root.
export function rewriteRootScripts(dir: string, moves: Map<string, string>) {
	for (const [from, to] of moves) {
		if (!from.startsWith(`src/${ROOT_AREA}/`) || !/\.(luau|tsx?)$/.test(to)) continue;
		const file = path.join(dir, to);
		const text = fs.readFileSync(file, "utf8");
		const next = text.replace(/\bscript\.Parent\??\.Parent\b/g, "script.Parent");
		if (next !== text) fs.writeFileSync(file, next);
	}
}

const SPECIFIER = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])(\.{1,2}(?:\/[^"']*)?)\2/g;
const TARGETS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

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

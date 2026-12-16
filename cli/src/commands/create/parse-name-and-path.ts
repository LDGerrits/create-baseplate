import os from "node:os";
import path from "node:path";

export function withSluggedName(input: string): string {
	const trimmed = input.replace(/[\\/]+$/, "");
	const base = path.basename(trimmed);
	if (trimmed === "" || base === "." || base === "..") return input;
	const slug = slugOf(base);
	if (slug === "" || slug === base) return input;
	return path.join(path.dirname(trimmed), slug);
}

export function slugOf(base: string): string {
	return base
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9._~-]+/g, "-")
		.replace(/^[-._~]+|-+$/g, "");
}

export function expandHome(input: string): string {
	return input === "~" || /^~[\\/]/.test(input) ? path.join(os.homedir(), input.slice(1)) : input;
}

/** The folder as typed, and the game's name: the folder's, slugged. */
export function parseNameAndPath(input: string): { name: string; dir: string } {
	const dir = path.resolve(input.replace(/[\\/]+$/, "") || ".");
	const base = path.basename(dir);
	return { name: slugOf(base) || base, dir };
}

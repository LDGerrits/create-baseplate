import os from "node:os";
import path from "node:path";

/**
 * What the user typed, its last part made a name npm takes when it isn't one: "Coin Rush" →
 * "coin-rush", "games/Coin Rush" → "games/coin-rush". "." and a part with nothing to keep stay.
 */
export function withSluggedName(input: string): string {
	const trimmed = input.replace(/[\\/]+$/, "");
	const base = path.basename(trimmed);
	if (trimmed === "" || base === "." || base === "..") return input;
	const slug = slugOf(base);
	if (slug === "" || slug === base) return input;
	return path.join(path.dirname(trimmed), slug);
}

/** `base` as a name npm takes: "Coin Rush" → "coin-rush". Empty when nothing is left to keep. */
export function slugOf(base: string): string {
	return base
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9._~-]+/g, "-")
		.replace(/^[-._~]+|-+$/g, "");
}

/** A leading ~ as the home folder, which a shell would have expanded but the prompt doesn't. */
export function expandHome(input: string): string {
	return input === "~" || /^~[\\/]/.test(input) ? path.join(os.homedir(), input.slice(1)) : input;
}

/**
 * Splits what the user typed into the project's name and the folder to create it in:
 * "my-game" → my-game in ./my-game; "games/my-game" → my-game in ./games/my-game;
 * "." → the current folder, named after it.
 */
export function parseNameAndPath(input: string): { name: string; dir: string } {
	const dir = path.resolve(input.replace(/[\\/]+$/, "") || ".");
	return { name: path.basename(dir), dir };
}

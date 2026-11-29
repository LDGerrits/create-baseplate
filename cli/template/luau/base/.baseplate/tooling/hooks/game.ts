// The game the tooling works on, and what it was made with: the nearest folder with both a
// package.json and a mise.toml, from where a task or hook runs (a multi-place game's place folders
// have neither), and the choices create-baseplate recorded in package.json's `baseplate` block.
import fs from "node:fs";
import path from "node:path";

/** The game's folder: the nearest one from `from` up that holds package.json and mise.toml. */
export function gameRoot(from: string = process.cwd()): string {
	let dir = path.resolve(from);
	for (;;) {
		if (fs.existsSync(path.join(dir, "package.json")) && fs.existsSync(path.join(dir, "mise.toml"))) return dir;
		const up = path.dirname(dir);
		if (up === dir) return path.resolve(from);
		dir = up;
	}
}

/** The choices that change what the tooling does. */
export interface GameSettings {
	/** Rojo manages the whole place (`full`), or Studio keeps the place and its world (`partial`). */
	managed: "full" | "partial";
	/** The game is several places, each a folder in projects/. */
	multiPlace: boolean;
	/** Asphalt uploads the game's images and sounds. */
	assets: boolean;
	/** This is the template itself, whose package.json records no game: its tooling is written here. */
	template: boolean;
}

/**
 * The game's settings, from package.json's `baseplate.addOns`. The template itself records none, and
 * is what a fully managed, single-place game without add-ons starts from.
 */
export function gameSettings(root: string = gameRoot()): GameSettings {
	let addOns: Record<string, unknown> = {};
	let template = true;
	try {
		const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as {
			baseplate?: { addOns?: Record<string, unknown> };
		};
		addOns = pkg.baseplate?.addOns ?? {};
		template = pkg.baseplate === undefined;
	} catch {}
	return {
		managed: addOns.managed === "partial" ? "partial" : "full",
		multiPlace: addOns.places === "multi",
		assets: addOns.assets === "asphalt",
		template,
	};
}

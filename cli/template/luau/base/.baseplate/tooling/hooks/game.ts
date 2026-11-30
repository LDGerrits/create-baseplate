// The game the tooling works on, and what it was made with: the nearest folder with both a
// package.json and a mise.toml, from where a task or hook runs (a multi-place game's place folders
// have neither), and the choices create-baseplate recorded in package.json's `baseplate` block.
// `gameModel` adds what the project files say: the places, the folders the Rojo project mounts and
// the side of each, and whether Rogen writes the project file. A hand-written project file reads the
// same way, so the tooling needs no Rogen to know where the code is.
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

export type Generator = "rogen" | "none";

/** The choices that change what the tooling does. */
export interface GameSettings {
	/** Rojo manages the whole place (`full`), or Studio keeps the place and its world (`partial`). */
	managed: "full" | "partial";
	/** The game is several places, each a folder in projects/. */
	multiPlace: boolean;
	/** Asphalt uploads the game's images and sounds. */
	assets: boolean;
	/** What writes the code's project file: Rogen, from a `*.rogen.json` beside it, or nobody (it is written by hand). */
	generator: Generator;
	/** This is the template itself, whose package.json records no game: its tooling is written here. */
	template: boolean;
}

/**
 * The game's settings, from package.json's `baseplate.addOns` and from whether a place has a Rogen
 * config. The template itself records none, and is what a fully managed, single-place game without
 * add-ons starts from.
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
		generator: placesOf(root).some((place) => place.rogenConfig !== undefined) ? "rogen" : "none",
		template,
	};
}

export type Side = "server" | "client" | "shared";

/** One place of the game, with the files that map its code. Paths are from the game's root, with `/`. */
export interface Place {
	name: string;
	/** `.`, or `projects/<name>` in a multi-place game. */
	dir: string;
	/** The Rogen config that writes the code's project file, if the place has one. */
	rogenConfig: string | undefined;
	/** The code's project file: what Rogen writes from the config (it may not be written yet), else a hand-written one that exists. */
	codeProject: string | undefined;
}

/** A folder or file the code's project file maps into the place, and the side it runs on. */
export interface Mount {
	place: string;
	/** From the game's root. In a roblox-ts game, a compiled folder is its TypeScript source (`out/` mapped back to `src/`). */
	path: string;
	/** The instance it becomes, from the service down: `["ServerScriptService", "features", "shop"]`. */
	instance: string[];
	side: Side;
	/** The project file says `{ "optional": ... }`: Rojo skips the mount when the path is missing. */
	optional: boolean;
}

export interface GameModel extends GameSettings {
	root: string;
	language: "luau" | "typescript";
	places: Place[];
	/** The first place's code project. */
	codeProject: string | undefined;
	/** What each place's code project maps, packages left out. */
	mounts: Mount[];
	/** The package folders it maps, as written in the project: Wally's, or node_modules' scopes and `include/` in roblox-ts. */
	packages: Mount[];
}

const ROGEN_CONFIG = /\.rogen\.json$/;

/**
 * The places, from the files: one at the root, or, when projects/ holds folders with a Rogen config
 * or a code project, each of those (`projects/<place>/default.*.json` as in a TypeScript game, or
 * `<place>.*.json` at the root as in a Luau one). A place without either isn't a place: common/, for
 * one, holds the code the places share.
 */
export function placesOf(root: string): Place[] {
	const exists = (file: string) => fs.existsSync(path.join(root, file));
	const place = (name: string, dir: string, configs: string[], projects: string[]): Place | undefined => {
		const rogenConfig = configs.find(exists);
		const codeProject =
			rogenConfig === undefined ? projects.find(exists) : rogenConfig.replace(ROGEN_CONFIG, ".project.json");
		return rogenConfig === undefined && codeProject === undefined ? undefined : { name, dir, rogenConfig, codeProject };
	};
	let names: string[] = [];
	try {
		names = fs
			.readdirSync(path.join(root, "projects"), { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => entry.name)
			.sort();
	} catch {}
	const found = names.flatMap((name) => {
		const dir = `projects/${name}`;
		const there = place(
			name,
			dir,
			[`${dir}/default.rogen.json`, `${name}.rogen.json`],
			[`${dir}/default.project.json`, `${name}.project.json`],
		);
		return there === undefined ? [] : [there];
	});
	if (found.length > 0) return found;
	let configs: string[] = [];
	try {
		configs = fs.readdirSync(root).filter((file) => ROGEN_CONFIG.test(file));
	} catch {}
	const config = configs.includes("default.rogen.json") ? "default.rogen.json" : configs.sort()[0];
	const name = path.basename(root);
	return [
		place(name, ".", config === undefined ? [] : [config], ["default.project.json"]) ?? {
			name,
			dir: ".",
			rogenConfig: undefined,
			codeProject: undefined,
		},
	];
}

const SERVER_SERVICES = new Set(["ServerScriptService", "ServerStorage"]);
const CLIENT_NODES = new Set([
	"StarterPlayerScripts",
	"StarterCharacterScripts",
	"StarterGui",
	"StarterPack",
	"ReplicatedFirst",
]);

/** The side an instance runs on, from where it sits: the server's services, the client's containers, else both. */
export function sideOf(instance: string[]): Side {
	if (instance.some((name) => CLIENT_NODES.has(name))) return "client";
	return SERVER_SERVICES.has(instance[0] ?? "") ? "server" : "shared";
}

const PACKAGE_FOLDERS = {
	luau: new Set(["Packages", "DevPackages", "ServerPackages"]),
	typescript: new Set(["node_modules", "include"]),
};

/** The game's language: what package.json records, else what its files say. */
function languageOf(root: string): GameModel["language"] {
	try {
		const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as {
			baseplate?: { language?: string };
		};
		if (pkg.baseplate?.language === "luau" || pkg.baseplate?.language === "typescript") return pkg.baseplate.language;
	} catch {}
	const typescript = fs.existsSync(path.join(root, "tsconfig.json")) && !fs.existsSync(path.join(root, "wally.toml"));
	return typescript ? "typescript" : "luau";
}

/** A compiler option of a tsconfig (which may hold comments), as a path from the root. */
function tsOption(root: string, file: string, name: string, fallback: string): string {
	let text = "";
	try {
		text = fs.readFileSync(path.join(root, file), "utf8");
	} catch {}
	return path.posix.normalize(new RegExp(`"${name}"\\s*:\\s*"([^"]+)"`).exec(text)?.[1] ?? fallback);
}

interface Found {
	instance: string[];
	path: string;
	optional: boolean;
}

/** Every `$path` of a project's tree, with the names of the instances above it. */
function pathsIn(tree: unknown, instance: string[] = []): Found[] {
	if (typeof tree !== "object" || tree === null || Array.isArray(tree)) return [];
	const node = tree as Record<string, unknown>;
	const own = node.$path;
	const optional = typeof own === "object" && own !== null ? (own as { optional?: unknown }).optional : undefined;
	const found: Found[] =
		typeof own === "string"
			? [{ instance, path: own, optional: false }]
			: typeof optional === "string"
				? [{ instance, path: optional, optional: true }]
				: [];
	return [
		...found,
		...Object.entries(node)
			.filter(([key]) => !key.startsWith("$"))
			.flatMap(([name, child]) => pathsIn(child, [...instance, name])),
	];
}

/**
 * The game as its files describe it: the settings, and, from each place's code project (the file Rogen
 * writes, or a hand-written one), the folders it mounts and the side of each.
 */
export function gameModel(root: string = gameRoot()): GameModel {
	const language = languageOf(root);
	const places = placesOf(root);
	const mounts: Mount[] = [];
	const packages: Mount[] = [];
	for (const place of places) {
		if (place.codeProject === undefined) continue;
		let tree: unknown;
		try {
			tree = (JSON.parse(fs.readFileSync(path.join(root, place.codeProject), "utf8")) as { tree?: unknown }).tree;
		} catch {
			continue;
		}
		// A multi-place game compiles each place from its own tsconfig at the root.
		const tsconfig = place.dir === "." ? "tsconfig.json" : `tsconfig.${place.name}.json`;
		const outDir = tsOption(root, tsconfig, "outDir", "out");
		const rootDir = tsOption(root, tsconfig, "rootDir", "src");
		for (const { instance, path: written, optional } of pathsIn(tree)) {
			const at = path.posix.normalize(
				path.posix.join(path.posix.dirname(place.codeProject), written.replaceAll("\\", "/")),
			);
			const side = sideOf(instance);
			if (PACKAGE_FOLDERS[language].has(at.split("/")[0] ?? "")) {
				packages.push({ place: place.name, path: at, instance, side, optional });
				continue;
			}
			const inOut = language === "typescript" ? path.posix.relative(outDir, at) : "..";
			const source = inOut.startsWith("..") || path.posix.isAbsolute(inOut) ? at : path.posix.join(rootDir, inOut);
			mounts.push({ place: place.name, path: source, instance, side, optional });
		}
	}
	return { ...gameSettings(root), root, language, places, codeProject: places[0]?.codeProject, mounts, packages };
}

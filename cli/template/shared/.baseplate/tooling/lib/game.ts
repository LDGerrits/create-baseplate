// The game the tooling works on, and what it was made with: the nearest folder with a mise.toml
// and a `.baseplate` folder, from where a task or hook runs (a multi-place game's place folders have neither), and the choices
// create-baseplate recorded in `.baseplate/project.json`.
// `gameModel` adds what the project files say: the places, the folders the Rojo project mounts and
// the side of each, and whether Rogen writes the project file. A hand-written project file reads the
// same way, so the tooling needs no Rogen to know where the code is.
import fs from "node:fs";
import path from "node:path";

/** Where create-baseplate records what it made: its version, language, add-ons, and what the user turned off in the check. */
export const RECORD_FILE = ".baseplate/project.json";

/** The game's folder: the nearest one from `from` up that holds mise.toml and `.baseplate`. */
export function gameRoot(from: string = process.cwd()): string {
	let dir = path.resolve(from);
	for (;;) {
		if (fs.existsSync(path.join(dir, "mise.toml")) && fs.existsSync(path.join(dir, ".baseplate"))) return dir;
		const up = path.dirname(dir);
		if (up === dir) return path.resolve(from);
		dir = up;
	}
}

export type Generator = "rogen" | "none";

/**
 * How the starter's code folders are laid out: Rogen's, a folder for each feature with its `server/`,
 * `client/` and `shared/` inside, or Rojo's, the side first (`src/server/features/<feature>`).
 */
export type Layout = "rogen" | "rojo";

export type PackageManager = "pnpm" | "npm" | "yarn" | "bun";

/** What compiles the game's TypeScript: Sloptor in the starter, `rbxtsc` in a roblox-ts project that has its own. */
export type Compiler = "sloptor" | "rbxtsc" | "none";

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
	/** This is the template itself, which records no game: its tooling is written here. */
	template: boolean;
	/** The package manager that installs the project's packages. */
	packageManager: PackageManager;
	compiler: Compiler;
	/** `rogen` for a project with a Rogen config, else `rojo`: the code is in side folders, as a starter in the Rojo layout, an empty project or an adopted one has it. */
	layout: Layout;
	/** `create-baseplate adopt` added the kit to a project that already existed (the record's `adopted`). */
	adopted: boolean;
}

/**
 * The files the tooling writes beside a place's code project: the code as a game (for builds, tests and
 * the sourcemap), and its copy for Jest. An adopted project's own project files may be named anything,
 * `game.project.json` included, so its generated ones are named apart and never overwrite one.
 */
export function generatedProjects(adopted: boolean): { game: string; test: string } {
	return adopted
		? { game: "baseplate.game.project.json", test: "baseplate.test.project.json" }
		: { game: "game.project.json", test: "test.project.json" };
}

/**
 * The project file a place is built, tested and typed from, from the place's folder: the code's own
 * where there is nothing to merge into it (one place, its world in Studio), else the generated one.
 * An adopted project always gets the generated one, which its editor settings name.
 */
export function gameProjectOf(root: string, dir = "."): string {
	const settings = gameSettings(root);
	const code = placesOf(root).find((place) => place.dir === dir)?.codeProject;
	const alone =
		!settings.adopted && dir === "." && settings.managed === "partial" && code !== undefined && !code.includes("/");
	return alone ? code : generatedProjects(settings.adopted).game;
}

/** A file the tooling writes as a project file of its own: never taken for the project's code. */
const isGeneratedProject = (name: string) => /^baseplate\.(game|test)\.project\.json$/.test(name);

/**
 * What a text records: a record file's own content, or the `baseplate` block of a package.json from
 * before the record moved out of it, as the commit that moved it still has. Undefined for text with
 * neither, which is the template itself, or isn't JSON.
 */
export function recordIn(text: string): Record<string, unknown> | undefined {
	try {
		const parsed: unknown = JSON.parse(text);
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return undefined;
		const block = (parsed as { baseplate?: unknown }).baseplate;
		if (typeof block === "object" && block !== null && !Array.isArray(block)) return block as Record<string, unknown>;
		return typeof (parsed as { language?: unknown }).language === "string"
			? (parsed as Record<string, unknown>)
			: undefined;
	} catch {
		return undefined;
	}
}

/** The game's record, `.baseplate/project.json`. Undefined for the template itself. */
export function readRecord(root: string = gameRoot()): Record<string, unknown> | undefined {
	try {
		return recordIn(fs.readFileSync(path.join(root, RECORD_FILE), "utf8"));
	} catch {
		return undefined;
	}
}

/**
 * The game's settings, from the record's `addOns` and from whether a place has a Rogen config. The
 * template itself records none, and is what a fully managed, single-place game without add-ons starts from.
 */
export function gameSettings(root: string = gameRoot()): GameSettings {
	const record = readRecord(root) as { addOns?: Record<string, unknown> } | undefined;
	const addOns = record?.addOns ?? {};
	const starter = isStarter(record);
	const generator = placesOf(root).some((place) => place.rogenConfig !== undefined) ? "rogen" : "none";
	const pkg = packageJson(root);
	const dependencies = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
	return {
		// Only a starter can keep its world in files: another project's place stays in Studio.
		managed: addOns.managed === "partial" || !starter ? "partial" : "full",
		multiPlace: addOns.places === "multi",
		assets: addOns.assets === "asphalt",
		generator,
		template: record === undefined,
		packageManager: packageManagerOf(root, pkg.packageManager),
		compiler: languageOf(root) !== "typescript" ? "none" : dependencies.includes("roblox-ts") ? "rbxtsc" : "sloptor",
		layout: generator === "rogen" ? "rogen" : "rojo",
		adopted: isAdopted(record),
	};
}

const LOCKFILES: [string, PackageManager][] = [
	["pnpm-lock.yaml", "pnpm"],
	["yarn.lock", "yarn"],
	["bun.lock", "bun"],
	["bun.lockb", "bun"],
	["package-lock.json", "npm"],
];

/** The package manager package.json's `packageManager` names, else the one whose lockfile is there, else pnpm, the starter's. */
function packageManagerOf(root: string, field: unknown): PackageManager {
	const named = typeof field === "string" ? /^(pnpm|npm|yarn|bun)@/.exec(field)?.[1] : undefined;
	if (named !== undefined) return named as PackageManager;
	return LOCKFILES.find(([file]) => fs.existsSync(path.join(root, file)))?.[1] ?? "pnpm";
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

/** The libraries the stack rules are about, found in the game's Wally or npm dependencies. */
export type Stack = "remo" | "flamework-networking" | "profilestore" | "lapis";

/** The tool managers whose files a project may keep besides mise.toml, in the order they are read. */
export const MANAGER_FILES = ["rokit.toml", "aftman.toml", "foreman.toml"] as const;

/** The tools the game is set up for: each is run only when its config is there. */
export interface Tools {
	stylua: boolean;
	selene: boolean;
	biome: boolean;
	eslint: boolean;
	/** The game has Wally packages: a wally.toml. */
	wally: boolean;
}

export interface GameModel extends GameSettings {
	root: string;
	language: "luau" | "typescript";
	/**
	 * A game made from the starter: the template itself, or a game that records its add-ons (or
	 * `start: "starter"`) in the record. The check's convention rules and the stack rules are on for it.
	 */
	starter: boolean;
	/** `create-baseplate adopt` added the kit to a project that already existed (the record's `adopted`). */
	adopted: boolean;
	places: Place[];
	/** The first place's code project. */
	codeProject: string | undefined;
	/** What each place's code project maps, packages left out. */
	mounts: Mount[];
	/** The package folders it maps, as written in the project: Wally's, or node_modules' scopes and `include/` in roblox-ts. */
	packages: Mount[];
	/** The libraries in the dependencies that the stack rules are about. */
	stack: Stack[];
	tools: Tools;
	/** The folders that hold the code that exist: a place's `src`, or the top folder of what its project file mounts. */
	roots: string[];
	/** In the Rojo layout, each of `roots`' `server`, `client` and `shared` folders, the side being the folder; in Rogen's, none. */
	sideRoots: string[];
	/** The folders of tests that exist (`tests/`, or a place's). */
	tests: string[];
	/** Every file under `roots` and `tests`, from the game's root, without packages and build output. */
	files: string[];
	/** Specs that ree runs (an `*.engine.spec` is for the real engine alone), UI stories and end-to-end tests the game has. */
	hasSpecs: boolean;
	hasStories: boolean;
	hasE2E: boolean;
	/** Where Jest is in the place, as instance names from the service down, when a package folder the project maps holds it. */
	jest: string[] | undefined;
	/** Jest is among the project's packages (wally.toml or package.json), installed or not, so a fresh clone counts. */
	hasJest: boolean;
	/** The project has specs ree can run and the Jest that runs them: what the test step and the write-tests skill are for. */
	jestSpecs: boolean;
	/** The Rokit, Aftman or Foreman file the project keeps its tools in, whose pins the check compares with mise.toml's. */
	toolManager: string | undefined;
	/** The containers Jest looks for specs in: the services and folders the code is mounted on. */
	testRoots: string[][];
}

/**
 * Whether the record says the game is a starter: `start: "starter"`, or, in a
 * record from before `start`, the add-ons it was made with. `start: "empty"` is an empty project, and
 * an adopted project's block says neither. Without a block the game is the template itself.
 */
export function isStarter(baseplate: unknown): boolean {
	if (baseplate === undefined) return true;
	if (typeof baseplate !== "object" || baseplate === null) return false;
	const block = baseplate as { addOns?: unknown; start?: unknown };
	if (block.start === "starter" || block.start === "empty") return block.start === "starter";
	return typeof block.addOns === "object" && block.addOns !== null;
}

/** Whether the record says that the project existed before create-baseplate. */
export const isAdopted = (baseplate: unknown): boolean =>
	typeof baseplate === "object" && baseplate !== null && "adopted" in baseplate;

/**
 * The mount that holds a source file, the deepest of those that do, and the file's instance path in
 * the place as the project gives it (a script's own name without its extension, a folder's `init` file
 * as the folder).
 */
export function mountOfFile(mounts: Mount[], file: string): { mount: Mount; instance: string[] } | undefined {
	let best: Mount | undefined;
	for (const mount of mounts) {
		if (file !== mount.path && !file.startsWith(`${mount.path}/`)) continue;
		if (best === undefined || mount.path.length > best.path.length) best = mount;
	}
	if (best === undefined) return undefined;
	const below = file === best.path ? [] : file.slice(best.path.length + 1).split("/");
	const last = below.at(-1)?.replace(/(\.server|\.client)?\.(luau?|tsx?)$/, "");
	const names =
		below.length === 0 ? [] : [...below.slice(0, -1), ...(last === "init" || last === undefined ? [] : [last])];
	return { mount: best, instance: [...best.instance, ...names] };
}

/** The end-to-end tests' folder for a source file: its place's, and for the shared code the `game` place's, else the first's. */
export function e2eFolderOf(places: Pick<Place, "name" | "dir">[], file: string): string {
	const place =
		places.find((one) => one.dir !== "." && file.startsWith(`${one.dir}/`)) ??
		places.find((one) => one.name === "game") ??
		places[0];
	return path.posix.join(place?.dir ?? ".", "tests", "e2e");
}

/** The file to change to map something into the place: the Rogen config where Rogen writes the project file, else the project file. */
export function mappedIn(model: Pick<GameModel, "generator" | "places" | "codeProject">): string {
	if (model.generator === "rogen")
		return model.places.find((place) => place.rogenConfig)?.rogenConfig ?? "default.rogen.json";
	return model.codeProject ?? "default.project.json";
}

/**
 * The side a source file runs on: a script's suffix decides (`.server.*` runs on the server, `.client.*`
 * on the client, wherever it is mounted: a `.server` script in Workspace or in the character's scripts is
 * still a server script), else its mount's, which is what modules take.
 */
export function sideOfFile(mounts: Mount[], file: string): Side | undefined {
	const mount = mountOfFile(mounts, file);
	if (mount === undefined) return undefined;
	const suffix = /\.(server|client)\.(luau?|tsx?)$/.exec(file)?.[1];
	return suffix === "server" || suffix === "client" ? suffix : mount.mount.side;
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
	// A project that already existed may keep its Rojo project under another name.
	let others: string[] = [];
	try {
		others = fs
			.readdirSync(root)
			.filter((file) => file.endsWith(".project.json") && !isGeneratedProject(file))
			.sort();
	} catch {}
	return [
		place(name, ".", config === undefined ? [] : [config], ["default.project.json", ...others]) ?? {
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

/** The game's language: what the record says, else what its files say. */
export function languageOf(root: string): GameModel["language"] {
	const language = readRecord(root)?.language;
	if (language === "luau" || language === "typescript") return language;
	const typescript = fs.existsSync(path.join(root, "tsconfig.json")) && !fs.existsSync(path.join(root, "wally.toml"));
	return typescript ? "typescript" : "luau";
}

/** A compiler option of a tsconfig (which may hold comments), as a path from the root. */
export function tsOption(root: string, file: string, name: string, fallback: string): string {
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
export function pathsIn(tree: unknown, instance: string[] = []): Found[] {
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
	const mounted = [...new Set(mounts.map((mount) => rootOf(mount.path)))].filter((dir) => isDirectory(root, dir));
	// Before the first generate a Rogen game has no project file: its config says where the code is.
	const roots = mounted.length > 0 ? mounted : rogenSources(root, places);
	const tests = places.map((place) => path.posix.join(place.dir, "tests")).filter((dir) => isDirectory(root, dir));
	const found = filesIn(root, [...roots, ...tests]);
	const code = mounts.filter((mount) => !mount.optional || fs.existsSync(path.join(root, mount.path)));
	const hasSpecs = found.some((file) => /\.spec\.(luau?|tsx?)$/.test(file) && !/\.engine\.spec\./.test(file));
	const hasE2E = tests.some((dir) => found.some((file) => file.startsWith(`${dir}/e2e/`)));
	const jest = jestOf(root, packages);
	const hasJest = jest !== undefined || jestPackage(root);
	const settings = gameSettings(root);
	return {
		...settings,
		root,
		language,
		starter: isStarter(readRecord(root)),
		places,
		codeProject: places[0]?.codeProject,
		mounts,
		packages,
		stack: stackOf(root),
		tools: toolsOf(root),
		roots,
		sideRoots: sideRootsOf(roots, settings.layout),
		tests,
		files: found,
		hasSpecs,
		hasStories: found.some((file) => /\.story\.(luau?|tsx?)$/.test(file)),
		hasE2E,
		jest,
		hasJest,
		jestSpecs: hasJest && (hasSpecs || hasE2E),
		toolManager: MANAGER_FILES.find((file) => fs.existsSync(path.join(root, file))),
		testRoots: uniqueNames(code.map((mount) => containerOf(mount.instance))),
	};
}

const WALLY_REALMS: Record<string, string> = {
	dependencies: "Packages",
	"server-dependencies": "ServerPackages",
	"dev-dependencies": "DevPackages",
};

/** The folders `wally install` fills for a wally.toml: one for each realm that lists a package. */
export function wallyFolders(toml: string): string[] {
	const folders: string[] = [];
	let realm = "";
	for (const line of toml.split(/\r?\n/)) {
		realm = /^\s*\[([\w-]+)\]/.exec(line)?.[1] ?? realm;
		const folder = WALLY_REALMS[realm];
		if (folder !== undefined && /^\s*[\w-]+\s*=\s*["'][^"'\s]+\/[^"'\s]+@/.test(line) && !folders.includes(folder)) {
			folders.push(folder);
		}
	}
	return folders;
}

/** Jest among the packages the project lists: Wally's `jsdotlua/jest`, or roblox-ts's `@rbxts/jest` and `@rbxts-js/jest`. */
function jestPackage(root: string): boolean {
	try {
		if (/\/jest(-globals)?@/i.test(fs.readFileSync(path.join(root, "wally.toml"), "utf8"))) return true;
	} catch {}
	const pkg = packageJson(root);
	return Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).some((name) =>
		/^@rbxts(-js)?\/jest(-globals)?$/.test(name),
	);
}

const SKIPPED_FOLDERS = new Set([
	"node_modules",
	"out",
	"include",
	"build",
	"dist",
	"Packages",
	"ServerPackages",
	"DevPackages",
	".git",
	".luau-lsp",
]);

const isDirectory = (root: string, dir: string) => {
	try {
		return fs.statSync(path.join(root, dir)).isDirectory();
	} catch {
		return false;
	}
};

function packageJson(root: string): {
	packageManager?: unknown;
	dependencies?: object;
	devDependencies?: object;
} {
	try {
		return JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as ReturnType<typeof packageJson>;
	} catch {
		return {};
	}
}

/** In the Rojo layout, each code folder's side folders, `src/server` and the others; in Rogen's, none. */
export const sideRootsOf = (roots: string[], layout: Layout): string[] =>
	layout === "rojo"
		? roots.flatMap((root) => (["server", "client", "shared"] as const).map((side) => `${root}/${side}`))
		: [];

/** The folders a Rogen game's configs name as its code (`sourcePaths`), else `src` and `projects`, that exist. */
function rogenSources(root: string, places: ReturnType<typeof placesOf>): string[] {
	if (!places.some((place) => place.rogenConfig !== undefined)) return [];
	const named = places.flatMap((place) => {
		if (place.rogenConfig === undefined) return [];
		try {
			const config = JSON.parse(fs.readFileSync(path.join(root, place.rogenConfig), "utf8")) as {
				sourcePaths?: unknown;
			};
			const paths = Array.isArray(config.sourcePaths) ? config.sourcePaths : [];
			return paths
				.filter((one): one is string => typeof one === "string")
				.map((one) => path.posix.join(place.dir, one));
		} catch {
			return [];
		}
	});
	const found = named.length > 0 ? named : ["src", "projects"];
	return [...new Set(found)].filter((dir) => isDirectory(root, dir));
}

/** The folder that holds the code a mount is in: the `src` folder it sits under, else its top folder. */
function rootOf(mountPath: string): string {
	const parts = mountPath.split("/");
	const src = parts.indexOf("src");
	return src === -1 ? (parts[0] ?? ".") : parts.slice(0, src + 1).join("/");
}

/**
 * Every file under these folders (`.` for the whole game), from the game's root, leaving out the
 * packages, build output and, at the root, the world.
 */
export function filesIn(root: string, dirs: string[]): string[] {
	const files: string[] = [];
	const walk = (dir: string) => {
		let entries: fs.Dirent[];
		try {
			entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			const at = dir === "." ? entry.name : `${dir}/${entry.name}`;
			if (entry.isDirectory()) {
				if (!SKIPPED_FOLDERS.has(entry.name) && at !== "world") walk(at);
			} else files.push(at);
		}
	};
	for (const dir of dirs) walk(dir);
	return files;
}

const STACK: [RegExp, Stack][] = [
	[/^(littensy|@rbxts)\/remo$/, "remo"],
	[/^@flamework\/networking$/, "flamework-networking"],
	[
		/^(lm-loleris\/profilestore|madstudioroblox\/profileservice|@rbxts\/profile-?store|@rbxts\/profileservice)$/,
		"profilestore",
	],
	[/^(nezuo\/lapis|@rbxts\/lapis)$/, "lapis"],
];

/** The stack's libraries among the game's Wally packages and npm dependencies. */
function stackOf(root: string): Stack[] {
	const names: string[] = [];
	try {
		const wally = fs.readFileSync(path.join(root, "wally.toml"), "utf8");
		for (const [, scope = "", name = ""] of wally.matchAll(/"([^"@\s/]+)\/([^"@\s/]+)@/g))
			names.push(`${scope}/${name}`.toLowerCase());
	} catch {}
	const pkg = packageJson(root);
	names.push(...Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).map((name) => name.toLowerCase()));
	return STACK.filter(([pattern]) => names.some((name) => pattern.test(name))).map(([, stack]) => stack);
}

/** The tools whose config the game has. */
export function toolsOf(root: string): Tools {
	const has = (...files: string[]) => files.some((file) => fs.existsSync(path.join(root, file)));
	return {
		stylua: has("stylua.toml", ".stylua.toml"),
		selene: has("selene.toml"),
		biome: has("biome.json", "biome.jsonc"),
		eslint: has(...["ts", "mts", "cts", "js", "mjs", "cjs"].map((ext) => `eslint.config.${ext}`)),
		wally: has("wally.toml"),
	};
}

/**
 * Where Jest is, from the package folders the project maps: Wally's link file or module in one, or
 * roblox-ts's `@rbxts-js/jest` folder, whose own project file names it `Jest`.
 */
function jestOf(root: string, packages: Mount[]): string[] | undefined {
	// A module, or a folder Rojo makes one of: `@rbxts/jest` holds only the types.
	const runs = (folder: string, name: string) => {
		const at = path.join(root, folder, name);
		try {
			if (fs.statSync(at).isFile()) return true;
		} catch {
			return false;
		}
		return ["default.project.json", "init.lua", "init.luau"].some((file) => fs.existsSync(path.join(at, file)));
	};
	const found = packages.find(({ path: folder }) => {
		try {
			return fs
				.readdirSync(path.join(root, folder))
				.some((name) => /^jest(\.luau?)?$/i.test(name) && runs(folder, name));
		} catch {
			return false;
		}
	});
	return found === undefined ? undefined : [...found.instance, "Jest"];
}

/** The service, or the folder under it, a mount's code runs in: where Jest looks for its specs. */
function containerOf(instance: string[]): string[] {
	const client = instance.findIndex((name) => CLIENT_NODES.has(name));
	if (client !== -1) return instance.slice(0, client + 1);
	return instance.slice(0, instance[0] === "ReplicatedStorage" ? 2 : 1);
}

const uniqueNames = (lists: string[][]) => [...new Map(lists.map((names) => [names.join("."), names])).values()];

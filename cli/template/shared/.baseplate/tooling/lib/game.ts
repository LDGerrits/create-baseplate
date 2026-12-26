import fs from "node:fs";
import path from "node:path";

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

/** A file as an agent at the game's root opens it: a task of one place runs in that place's folder. */
export const fromGameRoot = (file: string) => path.relative(gameRoot(), path.resolve(file)).replaceAll("\\", "/");

export type PackageManager = "pnpm" | "npm" | "yarn" | "bun";

/** What compiles the game's TypeScript: Sloptor in the starter, `rbxtsc` in a roblox-ts project that has its own. */
export type Compiler = "sloptor" | "rbxtsc" | "none";

export interface GameSettings {
	/** Rojo manages the whole place (`full`), or Studio keeps the place and its world (`partial`). */
	managed: "full" | "partial";
	multiPlace: boolean;
	/** This is the template itself, which records no game: its tooling is written here. */
	template: boolean;
	packageManager: PackageManager;
	compiler: Compiler;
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

const isGeneratedProject = (name: string) => /^baseplate\.(game|test)\.project\.json$/.test(name);

/** What a record file's text holds. Undefined for text without a language, or that isn't JSON. */
export function recordIn(text: string): Record<string, unknown> | undefined {
	try {
		const parsed: unknown = JSON.parse(text);
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return undefined;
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
 * The game's settings, from the record's `addOns`. The
 * template itself records none, and is what a fully managed, single-place game without add-ons starts from.
 */
export function gameSettings(root: string = gameRoot()): GameSettings {
	const record = readRecord(root) as { addOns?: Record<string, unknown> } | undefined;
	const addOns = record?.addOns ?? {};
	const starter = isStarter(record);
	const pkg = packageJson(root);
	const dependencies = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
	return {
		managed: addOns.managed === "partial" || !starter ? "partial" : "full",
		multiPlace: addOns.places === "multi",
		template: record === undefined,
		packageManager: packageManagerOf(root, pkg.packageManager).manager,
		compiler: languageOf(root) !== "typescript" ? "none" : dependencies.includes("roblox-ts") ? "rbxtsc" : "sloptor",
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

/**
 * The package manager package.json's `packageManager` names, else the one whose lockfile is there, else pnpm,
 * which installs the tooling's own packages.
 */
export function packageManagerOf(
	root: string,
	field: unknown,
): { manager: PackageManager; version: string | undefined; lockfile: string | undefined } {
	const lockfile = LOCKFILES.find(([file]) => fs.existsSync(path.join(root, file)));
	const named = typeof field === "string" ? /^(pnpm|npm|yarn|bun)@(\d[^+\s]*)/.exec(field) : null;
	if (named?.[1] !== undefined) {
		const manager = named[1] as PackageManager;
		const own = LOCKFILES.find(([file, owner]) => owner === manager && fs.existsSync(path.join(root, file)));
		return { manager, version: named[2], lockfile: own?.[0] };
	}
	return { manager: lockfile?.[1] ?? "pnpm", version: undefined, lockfile: lockfile?.[0] };
}

export type Side = "server" | "client" | "shared";

/** One place of the game, with the files that map its code. Paths are from the game's root, with `/`. */
export interface Place {
	name: string;
	/** `.`, or `projects/<name>` in a multi-place game. */
	dir: string;
	/** The code's project file, hand-written, that exists. */
	codeProject: string | undefined;
}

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

export type Stack = "remo" | "flamework-networking" | "profilestore" | "lapis";

/** The tool managers whose files a project may keep besides mise.toml, in the order they are read. */
export const MANAGER_FILES = ["rokit.toml", "aftman.toml", "foreman.toml"] as const;

/** The tools the game is set up for: each is run only when its config is there. */
export interface Tools {
	stylua: boolean;
	selene: boolean;
	biome: boolean;
	eslint: boolean;
	wally: boolean;
}

export interface GameModel extends GameSettings {
	root: string;
	language: "luau" | "typescript";
	/**
	 * A game made from the starter: the template itself, or a game whose record says `start: "starter"`.
	 * The check's convention rules and the stack rules are on for it.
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
	stack: Stack[];
	tools: Tools;
	/** The folders that hold the code that exist: a place's `src`, or the top folder of what its project file mounts. */
	roots: string[];
	/** The folders of tests that exist (`tests/`, or a place's). */
	tests: string[];
	/** Every file under `roots` and `tests`, from the game's root, without packages and build output. */
	files: string[];
	/** Specs that r-engine runs (an `*.engine.spec` is for the real engine alone), UI stories and end-to-end tests the game has. */
	hasSpecs: boolean;
	hasStories: boolean;
	hasE2E: boolean;
	/** Where Jest is in the place, as instance names from the service down, when a package folder the project maps holds it. */
	jest: string[] | undefined;
	/** Jest is among the project's packages (wally.toml or package.json), installed or not, so a fresh clone counts. */
	hasJest: boolean;
	/** The project has specs r-engine can run and the Jest that runs them: what the test step and the write-tests skill are for. */
	jestSpecs: boolean;
	/** The Rokit, Aftman or Foreman file the project keeps its tools in, whose pins the check compares with mise.toml's. */
	toolManager: string | undefined;
	/** The containers Jest looks for specs in: the services and folders the code is mounted on. */
	testRoots: string[][];
}

/**
 * Whether the record says the game is a starter (`start: "starter"`; `"empty"` is an empty project, and
 * an adopted project's record has no `start`). Without a record the game is the template itself.
 */
export function isStarter(record: unknown): boolean {
	if (record === undefined) return true;
	return typeof record === "object" && record !== null && "start" in record && record.start === "starter";
}

export const isAdopted = (baseplate: unknown): boolean =>
	typeof baseplate === "object" && baseplate !== null && "adopted" in baseplate;

/**
 * The mount that holds a source file, the deepest of those that do, and the file's instance path in
 * the place as the project gives it (a script's own name without its extension, a folder's `init` or, in
 * TypeScript, `index` file as the folder).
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
	const folder = /\.tsx?$/.test(file) ? "index" : "init";
	const names =
		below.length === 0 ? [] : [...below.slice(0, -1), ...(last === folder || last === undefined ? [] : [last])];
	return { mount: best, instance: [...best.instance, ...names] };
}

/** The file to change to map something into the place: its code's project file. */
export function mappedIn(model: Pick<GameModel, "codeProject">): string {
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

/**
 * The places, from the files: one at the root, or, when projects/ holds folders
 * with a code project, each of those (`projects/<place>/default.project.json`). A folder without one
 * isn't a place: common/, for one, holds the code the places share.
 */
export function placesOf(root: string): Place[] {
	const exists = (file: string) => fs.existsSync(path.join(root, file));
	const place = (name: string, dir: string, projects: string[]): Place | undefined => {
		const codeProject = projects.find(exists);
		return codeProject === undefined ? undefined : { name, dir, codeProject };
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
		const there = place(name, dir, [`${dir}/default.project.json`]);
		return there === undefined ? [] : [there];
	});
	if (found.length > 0) return found;
	const name = path.basename(root);
	let others: string[] = [];
	try {
		others = fs
			.readdirSync(root)
			.filter((file) => file.endsWith(".project.json") && !isGeneratedProject(file))
			.sort();
	} catch {}
	return [place(name, ".", ["default.project.json", ...others]) ?? { name, dir: ".", codeProject: undefined }];
}

const SERVER_SERVICES = new Set(["ServerScriptService", "ServerStorage"]);
const CLIENT_NODES = new Set([
	"StarterPlayerScripts",
	"StarterCharacterScripts",
	"StarterGui",
	"StarterPack",
	"ReplicatedFirst",
]);

export function sideOf(instance: string[]): Side {
	if (instance.some((name) => CLIENT_NODES.has(name))) return "client";
	if (SERVER_SERVICES.has(instance[0] ?? "")) return "server";
	// ReplicatedStorage.Client: the server can load it, but its name says whose it is.
	return instance.some((name) => /^client$/i.test(name)) ? "client" : "shared";
}

const PACKAGE_FOLDERS = {
	luau: new Set(["Packages", "DevPackages", "ServerPackages"]),
	typescript: new Set(["node_modules", "include"]),
};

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

/** The generated types of a roblox-ts place's map, from the root: in the folder its tsconfig compiles. */
export function worldTypesOf(root: string, dir: string): string {
	const rootDir = tsOption(root, "tsconfig.json", "rootDir", "src");
	return path.posix.join(dir, dir === "." && rootDir !== "." ? rootDir : "src", "world.d.ts");
}

interface Found {
	instance: string[];
	path: string;
	optional: boolean;
}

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

/** The TypeScript file of a compiled one a project mounts by itself; a folder, or a module written in Luau, as it is. */
function compiledFrom(root: string, file: string): string {
	if (!file.endsWith(".luau")) return file;
	const source = file.replace(/\.luau$/, "").replace(/(^|\/)init(\.server|\.client)?$/, "$1index$2");
	const written = [".ts", ".tsx"].map((extension) => source + extension);
	return written.find((at) => fs.existsSync(path.join(root, at))) ?? file;
}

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
			const source =
				inOut.startsWith("..") || path.posix.isAbsolute(inOut)
					? at
					: compiledFrom(root, path.posix.join(rootDir, inOut));
			mounts.push({ place: place.name, path: source, instance, side, optional });
		}
	}
	const mounted = [...new Set(mounts.map((mount) => rootOf(mount.path)))].filter((dir) => isDirectory(root, dir));
	const roots = mounted;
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

/** The file `wally install` writes for each package a wally.toml lists, such as `Packages/Remo.lua`. */
export function wallyPackages(toml: string): string[] {
	let realm = "";
	return toml.split(/\r?\n/).flatMap((line) => {
		realm = /^\s*\[([\w-]+)\]/.exec(line)?.[1] ?? realm;
		const folder = WALLY_REALMS[realm];
		const name = /^\s*([\w-]+)\s*=\s*["'][^"'\s]+\/[^"'\s]+@/.exec(line)?.[1];
		return folder === undefined || name === undefined ? [] : [`${folder}/${name}.lua`];
	});
}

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

/** What a JSON file of the game holds; for a script, which it ends when the file isn't JSON, saying where. */
export function readJson(file: string) {
	try {
		return JSON.parse(fs.readFileSync(file, "utf8"));
	} catch (error) {
		console.error(`✗ ${path.relative(gameRoot(), path.resolve(file))}: ${(error as Error).message}`);
		process.exit(1);
	}
}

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

function containerOf(instance: string[]): string[] {
	const client = instance.findIndex((name) => CLIENT_NODES.has(name));
	if (client !== -1) return instance.slice(0, client + 1);
	return instance.slice(0, instance[0] === "ReplicatedStorage" ? 2 : 1);
}

const uniqueNames = (lists: string[][]) => [...new Map(lists.map((names) => [names.join("."), names])).values()];

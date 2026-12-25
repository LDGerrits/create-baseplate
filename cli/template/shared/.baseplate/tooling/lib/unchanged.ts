// What the check needn't look at again: a file that passed a step passes it again as long as the file, all it
// imports, however far, and the step's own setup are the same. A pass is kept as one hash of all that, in the
// repository's .git folder, where each worktree finds the passes of the others.
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isMarkdown, partId, stateId } from "./fingerprint.ts";
import { filesIn, gameRoot, tsOption } from "./game.ts";
import { spawnSync } from "./spawn.ts";

export const hashOf = (...parts: (string | Buffer)[]) => {
	const hash = createHash("sha256");
	for (const part of parts) hash.update(part).update("\0");
	return hash.digest("hex").slice(0, 32);
};

/** What this uses of the game's own TypeScript, which a Luau game doesn't have. */
interface TypeScript {
	sys: { readFile: (file: string) => string | undefined };
	readConfigFile: (file: string, read: (file: string) => string | undefined) => { config?: unknown; error?: unknown };
	parseJsonConfigFileContent: (config: unknown, host: object, root: string) => { fileNames: string[]; options: object };
	createModuleResolutionCache: (root: string, name: (file: string) => string, options: object) => object;
	preProcessFile: (
		text: string,
		imports: boolean,
		javascript: boolean,
	) => { importedFiles: { fileName: string }[]; referencedFiles: { fileName: string }[] };
	resolveModuleName: (
		name: string,
		from: string,
		options: object,
		host: object,
		cache: object,
	) => { resolvedModule?: { resolvedFileName: string } };
}

const slashed = (file: string) => file.split(path.sep).join("/");

/** Every file is looked at: on CI, before a push, and with `mise run check --all`. */
export const looksAtAll = () => (process.env.CI ?? "") !== "" || process.env.BASEPLATE_CHECK_ALL === "1";

/** The hash of a file, or that there is none. */
export function fileHash(root: string, file: string): string {
	try {
		return hashOf(fs.readFileSync(path.join(root, file)));
	} catch {
		return "none";
	}
}

/** What is installed, as the package manager writes it in node_modules; it is the same in each worktree. */
export const installedId = (root: string) =>
	hashOf(
		...["node_modules/.pnpm/lock.yaml", "node_modules/.package-lock.json", "node_modules/.yarn-state.yml"].map((file) =>
			fileHash(root, file),
		),
		...["pnpm-lock.yaml", "package-lock.json", "yarn.lock", "bun.lock", "bun.lockb", "package.json"].map((file) =>
			fileHash(root, file),
		),
		process.version,
	);

export interface Imports {
	/** The code the tsconfig compiles, from the root. */
	files: string[];
	/** A file's hash with that of each file it imports, however far. */
	idOf: (file: string) => string;
	/** The file and those it imports, however far. */
	reach: (file: string) => string[];
	/** The declarations every file sees without importing them. */
	globals: string;
	/** Those of these files that hold something else now than when they were read. */
	changed: () => Set<string>;
}

/** What each file of the game imports, as its own TypeScript resolves it. Undefined where one tsconfig isn't the whole of it. */
export function importsOf(root: string): Imports | undefined {
	if (!fs.existsSync(path.join(root, "tsconfig.json")) || fs.existsSync(path.join(root, "projects"))) return undefined;
	let ts: TypeScript;
	try {
		ts = createRequire(path.join(root, "package.json"))("typescript") as TypeScript;
	} catch {
		return undefined;
	}
	const { config, error } = ts.readConfigFile(path.join(root, "tsconfig.json"), ts.sys.readFile);
	if (error !== undefined) return undefined;
	const { fileNames, options } = ts.parseJsonConfigFileContent(config, ts.sys, root);
	const cache = ts.createModuleResolutionCache(root, (name) => name, options);
	const read = new Map<string, { hash: string; text: string; imports: string[]; global: boolean }>();
	const inGame = (file: string) =>
		!file.startsWith("../") && !path.isAbsolute(file) && !/(^|\/)node_modules\//.test(file);

	const look = (file: string) => {
		const known = read.get(file);
		if (known !== undefined) return known;
		const at = path.join(root, file);
		let text = "";
		try {
			text = fs.readFileSync(at, "utf8");
		} catch {}
		const code = /\.[cm]?[jt]sx?$/.test(file);
		const found = code ? ts.preProcessFile(text, true, true) : undefined;
		const missing: string[] = [];
		const imports = (found?.importedFiles ?? []).flatMap(({ fileName }) => {
			const to = ts.resolveModuleName(fileName, at, options, ts.sys, cache).resolvedModule?.resolvedFileName;
			if (to === undefined) missing.push(fileName);
			const inside = to === undefined ? undefined : slashed(path.relative(root, to));
			return inside !== undefined && inGame(inside) ? [inside] : [];
		});
		for (const { fileName } of found?.referencedFiles ?? [])
			imports.push(slashed(path.relative(root, path.resolve(path.dirname(at), fileName))));
		// A hand-written Luau module is behind the declaration beside it.
		if (file.endsWith(".d.ts") && fs.existsSync(at.replace(/\.d\.ts$/, ".luau")))
			imports.push(file.replace(/\.d\.ts$/, ".luau"));
		const entry = {
			hash: hashOf(text, ...missing),
			text: fileHash(root, file),
			imports,
			global:
				/\bdeclare\s+(global|module|namespace)\b/.test(text) ||
				!/^\s*(import|export)\b/m.test(text.replace(/\/\*[\s\S]*?\*\//g, "")),
		};
		read.set(file, entry);
		return entry;
	};

	const files = fileNames.map((file) => slashed(path.relative(root, file))).sort();
	const reach = (file: string) => {
		const seen = new Set([file]);
		for (const one of seen) for (const to of look(one).imports) seen.add(to);
		return [...seen].sort();
	};
	const idOf = (file: string) => hashOf(file, ...reach(file).flatMap((one) => [one, look(one).hash]));
	return {
		files,
		reach,
		idOf,
		changed: () => new Set([...read].filter(([file, { text }]) => fileHash(root, file) !== text).map(([file]) => file)),
		globals: hashOf(...files.filter((file) => look(file).global).map(idOf)),
	};
}

export interface Passes {
	has: (id: string) => boolean;
	add: (ids: Iterable<string>) => void;
}

// A pass is 33 bytes, so this holds those of hundreds of changes to a big game.
const MOST_BYTES = 4 * 1024 * 1024;

function keptIn(root: string): string | undefined {
	const git = spawnSync("git", ["rev-parse", "--git-common-dir"], { cwd: root, encoding: "utf8" });
	return git.status === 0 ? path.resolve(root, git.stdout.trim(), "baseplate-passed") : undefined;
}

/**
 * What each spec cost to run when it last did, by its file, for every worktree. A small change isn't kept, so that
 * a spec shares an engine with the same others each time.
 */
export function specWork(root: string): { of: Map<string, number>; keep: (fresh: Map<string, number>) => void } {
	const folder = keptIn(root);
	const file = path.join(folder ?? root, "spec-work.json");
	const read = () => {
		try {
			const held: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
			return Object.entries(held ?? {}).filter((one): one is [string, number] => typeof one[1] === "number");
		} catch {
			return [];
		}
	};
	const of = new Map(folder === undefined ? [] : read());
	return {
		of,
		keep: (fresh) => {
			const moved = [...fresh].filter(([spec, work]) => {
				const before = of.get(spec);
				return before === undefined || Math.abs(work - before) > Math.max(0.01, before / 5);
			});
			if (folder === undefined || moved.length === 0) return;
			try {
				fs.mkdirSync(folder, { recursive: true });
				fs.writeFileSync(`${file}.${process.pid}`, JSON.stringify(Object.fromEntries([...read(), ...moved])));
				fs.renameSync(`${file}.${process.pid}`, file);
			} catch {}
		},
	};
}

/** The passes of one step, by id. Outside git, or where .git can't be written to, nothing is kept. */
export function passesOf(root: string, step: string, mostBytes = MOST_BYTES): Passes {
	const folder = keptIn(root);
	const file = folder === undefined ? undefined : path.join(folder, step);
	let known = new Set<string>();
	try {
		if (file !== undefined) known = new Set(fs.readFileSync(file, "utf8").split("\n").filter(Boolean));
	} catch {}
	return {
		has: (id) => known.has(id),
		add: (ids) => {
			const fresh = [...new Set(ids)].filter((id) => !known.has(id));
			if (file === undefined || folder === undefined || fresh.length === 0) return;
			for (const id of fresh) known.add(id);
			try {
				fs.mkdirSync(folder, { recursive: true });
				// Several checks may write at once: one short write to the end of a file goes in whole.
				fs.appendFileSync(file, `\n${fresh.join("\n")}\n`);
				if (fs.statSync(file).size <= mostBytes) return;
				const lines = fs.readFileSync(file, "utf8").split("\n");
				fs.writeFileSync(`${file}.${process.pid}`, `${lines.slice(lines.length / 2).join("\n")}\n`);
				fs.renameSync(`${file}.${process.pid}`, file);
			} catch {}
		},
	};
}

/** Says for the check's last line how much of a step's work there was to do. */
export function noteLooked(step: string, looked: number, all: number, what: string) {
	const file = process.env.BASEPLATE_LOOKED;
	if (file !== undefined && looked < all) fs.appendFileSync(file, `${step} ${looked} of ${all} ${what}\n`);
}

const STRING_OR_COMMENT = /"(?:\\.|[^"\\\n])*"|--\[(=*)\[[\s\S]*?\]\1\]|--[^\n]*/g;
const RUNTIME = /^local TS = require\(.*$/m;
const IMPORT = /\bTS\.(?:import|getModule)\(script\b(?:[^()]|\([^()]*\))*\)/g;

/**
 * Whether a compiled module gets code only through its imports, so that those are all it runs: without its own
 * `script`, a `require` or a Flamework path it reaches no other module.
 */
export const onlyImports = (luau: string) =>
	!/\b(script|require|_?addPaths|loadstring|getfenv|setfenv|_G|shared)\b/.test(
		luau
			.replace(STRING_OR_COMMENT, (found) => (found.startsWith('"') ? '""' : ""))
			.replace(RUNTIME, "")
			.replace(IMPORT, ""),
	);

export interface ModulesRun {
	/** What the game's source files of this name compile to. */
	compiled: (name: RegExp) => string[];
	/**
	 * What running this compiled file depends on, in one hash: the modules it imports, however far, and everything in
	 * the game that isn't a module. Undefined when one of its modules reaches another without an import.
	 */
	idOf: (file: string) => string | undefined;
	/** The ids of these files, but not of one with a module that was written since it was read. */
	unmoved: (files: string[]) => string[];
}

/** For a game whose modules' imports can be told, what running one of them alone in the engine depends on. */
export function modulesRun(gameProject: string): ModulesRun | undefined {
	const root = gameRoot();
	const imports = path.resolve(root) === process.cwd() ? importsOf(root) : undefined;
	const tree = imports === undefined ? undefined : stateId(root, "files");
	const isModule = (file: string) => /^src\/.*\.tsx?$/.test(file);
	const rest = tree && partId(root, tree, (file) => !isModule(file) && !/^tests\/|\.md$/.test(file));
	if (imports === undefined || rest === undefined || tsOption(root, "tsconfig.json", "rootDir", "src") !== "src")
		return undefined;
	const out = tsOption(root, "tsconfig.json", "outDir", "out");
	const compiledTo = (file: string) =>
		file
			.replace(/^src\//, `${out}/`)
			.replace(/\.tsx?$/, ".luau")
			.replace(/(^|\/)index\.luau$/, "$1init.luau");
	const tools = (process.env.PATH ?? "").split(path.delimiter).filter((folder) => /[\\/]installs[\\/]/.test(folder));
	const ignored = filesIn(root, ["include", "src"]).filter((file) => !isModule(file));
	const all = hashOf(
		rest,
		installedId(root),
		imports.globals,
		...[...new Set(tools)].sort(),
		// What git may ignore.
		...[gameProject, ...ignored.sort()].flatMap((file) => [file, fileHash(root, file)]),
	);
	const known = new Map<string, { hash: string; alone: boolean } | undefined>();
	const read = (module: string) => {
		if (!known.has(module)) {
			let text: string | undefined;
			try {
				text = fs.readFileSync(path.join(root, compiledTo(module)), "utf8");
			} catch {}
			known.set(module, text === undefined ? undefined : { hash: hashOf(text), alone: onlyImports(text) });
		}
		return known.get(module);
	};
	const sources = new Map(imports.files.map((file) => [compiledTo(file), file]));
	const idOf = (file: string) => {
		const source = sources.get(file);
		if (source === undefined) return undefined;
		const modules = imports.reach(source).filter((one) => !one.endsWith(".d.ts"));
		const texts = modules.map(read);
		if (!texts.every((text) => text?.alone === true)) return undefined;
		return hashOf(all, imports.idOf(source), ...texts.map((text) => text?.hash ?? ""));
	};
	return {
		compiled: (name) => imports.files.filter((file) => name.test(file)).map(compiledTo),
		idOf,
		unmoved: (files) => {
			const changed = imports.changed();
			return files.flatMap((file) => {
				const moved = imports.reach(sources.get(file) ?? file).some((one) => changed.has(one));
				return moved ? [] : (idOf(file) ?? []);
			});
		},
	};
}

/** A tree as the check reads it: Markdown aside. */
const readBy = (root: string, tree: string) => partId(root, tree, (file) => !isMarkdown(file));

/** Keeps, for every worktree, that the check passed on this tree and left nothing out. */
export function recordFullPass(root: string, tree: string): void {
	passesOf(root, "full").add([readBy(root, tree) ?? []].flat());
}

export function fullyPassed(root: string, tree: string): boolean {
	const id = readBy(root, tree);
	return id !== undefined && passesOf(root, "full").has(id);
}

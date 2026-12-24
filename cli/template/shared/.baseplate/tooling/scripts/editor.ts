// Opens every source file in the language servers the editor and the agents' plugins run, with the
// game's .vscode/settings.json, and fails on an error any of them shows: the check's own steps run the
// same tools with other options, so an error can show in the editor while they pass. --tooling opens
// Baseplate's tooling instead of the game's files. With --wait it starts at once and waits for the steps
// before it only where it reads what they write.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import spawn from "cross-spawn";
import { gameProjectOf, gameRoot, gameSettings, languageOf } from "../lib/game.ts";
import { type Diagnostic, errorsIn, nestSettings, ServerSilent, tsserverErrors } from "../lib/lsp.ts";
import { writeIfChanged } from "../lib/rojo-project.ts";
import { fileHash, hashOf, importsOf, installedId, looksAtAll, noteLooked, passesOf } from "../lib/unchanged.ts";
import { outOfTime, UNFINISHED } from "../lib/unfinished.ts";
import { released } from "../lib/warm.ts";
import { ROBLOX_TYPES, robloxTypes } from "./luau-types.ts";

const ROOT = gameRoot();
process.chdir(ROOT);
const tooling = process.argv.includes("--tooling");
const ready = process.argv.includes("--wait") ? released() : Promise.resolve();
const SKIPPED = new Set(["node_modules", "out", "include", "build", "Packages", "DevPackages", "ServerPackages"]);

function readSettings(): Record<string, unknown> {
	const file = path.join(".vscode", "settings.json");
	if (!fs.existsSync(file)) return {};
	try {
		return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\s*\/\/.*$/gm, "")) as Record<string, unknown>;
	} catch {
		return {};
	}
}
const settings = readSettings();

const globPattern = (glob: string) =>
	new RegExp(
		`^${glob
			.replace(/[.+^${}()|[\]\\]/g, "\\$&")
			.replace(/\*\*\//g, "(?:.*/)?")
			.replace(/\*\*/g, ".*")
			.replace(/\*/g, "[^/]*")}$`,
	);
const ignored = ((settings["luau-lsp.ignoreGlobs"] as string[] | undefined) ?? []).map(globPattern);

function sources(extensions: string[]): string[] {
	const found: string[] = [];
	const walk = (dir: string) => {
		for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
			const file = path.join(dir, entry.name);
			if (entry.isDirectory()) {
				if (!SKIPPED.has(entry.name) && (tooling || !entry.name.startsWith("."))) walk(file);
			} else if (extensions.some((extension) => entry.name.endsWith(extension))) {
				found.push(file);
			}
		}
	};
	walk(tooling ? path.join(".baseplate", "tooling") : ".");
	return found.filter((file) => !ignored.some((pattern) => pattern.test(file.split(path.sep).join("/"))));
}

// `generate` writes the sourcemap the settings name when the game has no TypeScript compiler: writing it
// again would reload luau-lsp for nothing, and race the steps reading it.
function generated(): boolean {
	const project = settings["luau-lsp.sourcemap.rojoProjectFile"] ?? "default.project.json";
	return (
		typeof settings["luau-lsp.sourcemap.generatorCommand"] !== "string" &&
		gameSettings(ROOT).compiler === "none" &&
		settings["luau-lsp.sourcemap.includeNonScripts"] === true &&
		project === gameProjectOf(ROOT) &&
		fs.existsSync("sourcemap.json")
	);
}

const SOURCEMAP_SECONDS = 120;
function stopLate(error: Error | undefined | null) {
	if ((error as NodeJS.ErrnoException | undefined)?.code !== "ETIMEDOUT") return;
	console.log(outOfTime("the sourcemap", SOURCEMAP_SECONDS));
	process.exit(UNFINISHED);
}

function writeSourcemap(): string | undefined {
	if (generated()) return undefined;
	const generator = settings["luau-lsp.sourcemap.generatorCommand"];
	// Once: the editor runs a generator with --watch for as long as it is open. It is a command line, as
	// the editor runs it.
	if (typeof generator === "string") {
		const run = spawnSync(generator.replace(/\s--watch\b/, ""), {
			shell: true,
			encoding: "utf8",
			timeout: SOURCEMAP_SECONDS * 1000,
		});
		stopLate(run.error);
		return run.status === 0 ? undefined : `the sourcemap: ${run.stderr || run.error?.message || ""}`.trim();
	}
	const run = spawn.sync(
		"rojo",
		[
			"sourcemap",
			(settings["luau-lsp.sourcemap.rojoProjectFile"] as string | undefined) ?? "default.project.json",
			...(settings["luau-lsp.sourcemap.includeNonScripts"] === true ? ["--include-non-scripts"] : []),
		],
		{ encoding: "utf8", timeout: SOURCEMAP_SECONDS * 1000, maxBuffer: 256 * 1024 * 1024 },
	);
	stopLate(run.error);
	if (run.status !== 0) return `the sourcemap: ${run.stderr || run.error?.message || ""}`.trim();
	writeIfChanged("sourcemap.json", run.stdout);
	return undefined;
}

async function luauErrors(): Promise<Diagnostic[]> {
	const luau = sources([".luau", ".lua"]);
	if (luau.length === 0) return [];
	if (!generated()) await ready;
	const problem = writeSourcemap() ?? (await robloxTypes());
	if (problem !== undefined) {
		console.error(problem);
		process.exit(1);
	}
	return errorsIn(
		{
			command: "luau-lsp",
			args: [
				"lsp",
				"--stdio",
				...(fs.existsSync(path.join(".vscode", "settings.json"))
					? [`--settings=${path.join(".vscode", "settings.json")}`]
					: []),
				`--flag:LuauSolverV2=${settings["luau-lsp.fflags.enableNewSolver"] === true}`,
				`--definitions=@roblox=${ROBLOX_TYPES}`,
				...(fs.existsSync(".luaurc") ? ["--base-luaurc=.luaurc"] : []),
			],
			cwd: ROOT,
			settings: nestSettings(settings),
		},
		luau.map((file) => path.resolve(file)),
		() => "luau",
	);
}

// The TypeScript the editor opens: the game's own TypeScript where it has one (VS Code's
// typescript.tsdk), else the tooling's, as close as the project has to the one VS Code brings. A Luau game's
// root configs (rbx-forge's, Jest's) are the tooling's to check (`--tooling`, and `tooling-types`).
const tsserver = [
	path.join("node_modules", "typescript", "lib", "tsserver.js"),
	path.join(".baseplate", "tooling", "packages", "starter", "node_modules", "typescript", "lib", "tsserver.js"),
].find((file) => fs.existsSync(file));
const typescript = tooling || languageOf(ROOT) === "typescript" ? sources([".ts", ".tsx"]) : [];

/** The TypeScript files to open, and what to keep once those are fine: a file whose types can't have changed isn't. */
function toOpen(): { files: string[]; pass: (wrong: Set<string>) => void } {
	const imports = tooling || typescript.length === 0 ? undefined : importsOf(ROOT);
	if (imports === undefined) return { files: typescript, pass: () => {} };
	const passes = passesOf(ROOT, "editor");
	const setup = [
		...fs.readdirSync(".").filter((name) => /^tsconfig.*\.json$/.test(name)),
		".vscode/settings.json",
		...["tsconfig.json", "pnpm-lock.yaml", "scripts/editor.ts", "lib/lsp.ts"].map(
			(file) => `.baseplate/tooling/${file}`,
		),
	];
	const setupNow = () => hashOf(...setup.map((file) => fileHash(ROOT, file)));
	const before = setupNow();
	const all = hashOf(before, imports.globals, installedId(ROOT));
	const ids = new Map(
		typescript.map((file) => [file, hashOf(all, imports.idOf(file.split(path.sep).join("/")))] as const),
	);
	const files = looksAtAll() ? typescript : typescript.filter((file) => !passes.has(ids.get(file) ?? ""));
	noteLooked("editor", files.length, typescript.length, "TypeScript files");
	return {
		files,
		pass: (wrong) => {
			if (setupNow() !== before) return;
			const changed = imports.changed();
			passes.add(
				files.flatMap((file) => {
					const name = file.split(path.sep).join("/");
					return wrong.has(name) || imports.reach(name).some((one) => changed.has(one)) ? [] : (ids.get(file) ?? []);
				}),
			);
		},
	};
}

const open = toOpen();
const [luau, ts] = await Promise.all([
	luauErrors(),
	open.files.length > 0 && tsserver !== undefined
		? tsserverErrors(
				path.resolve(tsserver),
				ROOT,
				open.files.map((file) => path.resolve(file)),
			)
		: [],
]).catch((error: Error): never => {
	if (error instanceof ServerSilent) {
		console.log(error.message);
		process.exit(UNFINISHED);
	}
	console.error(`[ERROR] ${error.message}`);
	process.exit(2);
});
await ready;
const errors = [...luau, ...ts];
const fileOf = (error: Diagnostic) => path.relative(ROOT, fileURLToPath(error.uri)).split(path.sep).join("/");
if (tsserver !== undefined) open.pass(new Set(ts.map(fileOf)));
for (const error of errors) {
	console.log(`${fileOf(error)}:${error.line}:${error.character}: ${error.message}`);
}
if (errors.length > 0) {
	console.log(
		`${errors.length} error${errors.length === 1 ? "" : "s"} the editor shows, which the check's other steps passed.`,
	);
	process.exit(1);
}

// Type-checks the game's Luau with luau-lsp: strict (.luaurc), against every instance in the place
// (sourcemap.json, which `mise run generate` writes from game.project.json, with the world in a fully managed game), with
// Roblox's API types (.luau-lsp/, from .baseplate/tooling/scripts/luau-types.ts), and the editor's luau-lsp settings
// (.vscode/settings.json, which holds no comments: luau-lsp can't read them), so the check and the
// editor agree: types for every instance (`luau-lsp.diagnostics.strictDatamodelTypes`; without it,
// `game`, `script` and `workspace` are untyped). Reports problems in the game's own
// code and tests; the packages' are theirs. Runs in a place's folder, as `mise run check` runs it. Given
// files, it type-checks only those, as the edit hook asks after a shell command.
import fs from "node:fs";
import path from "node:path";
// cross-spawn finds luau-lsp on Windows without a shell, which would split paths with spaces.
import spawn from "cross-spawn";
import { gameModel, generatedProjects } from "../hooks/game.ts";
import { ROBLOX_TYPES } from "./luau-types.ts";

const ROOT = process.env.ROOT ?? process.cwd();
const definitions = path.join(ROOT, ROBLOX_TYPES);
if (!fs.existsSync(definitions)) {
	console.error("Roblox's types for luau-lsp are missing: run `mise run generate`.");
	process.exit(1);
}
// With --tooling, the tooling's own Luau (its Lune scripts and the test harness), from the root.
const tooling = process.argv[2] === "--tooling";
const model = gameModel(ROOT);
// This place's folders, from here, and the shared code's in a multi-place game, from the game's root.
const placeSources = tooling
	? [path.join(".baseplate", "tooling", "scripts")]
	: [...model.roots, ...model.tests].flatMap((folder) => {
			const full = path.join(ROOT, folder);
			const here = path.relative(process.cwd(), full);
			if (!fs.existsSync(full)) return [];
			if (!here.startsWith("..")) return [here];
			return folder.startsWith("projects/common/") ? [full] : [];
		});
const given = tooling ? [] : process.argv.slice(2).map((file) => path.resolve(ROOT, file));
const sources =
	given.length === 0
		? placeSources
		: given
				.filter(
					(file) =>
						fs.existsSync(file) && placeSources.some((dir) => !path.relative(path.resolve(dir), file).startsWith("..")),
				)
				.map((file) => path.relative(process.cwd(), file));
if (sources.length === 0) process.exit(0);
const gameProject = generatedProjects(model.adopted).game;
const project = (fs.existsSync(gameProject) ? JSON.parse(fs.readFileSync(gameProject, "utf8")) : {}) as {
	globIgnorePaths?: string[];
};
// luau-lsp matches its globs against paths from here, as the project file's are.
const ignored = (project.globIgnorePaths ?? []).map((glob) => `--ignore=${glob}`);

const HINTS: [RegExp, string][] = [
	[
		/not found in external type 'StarterPlayer'/,
		"client code is copied into StarterPlayerScripts, so drop one `.Parent`: from `" +
			(model.layout === "rojo" ? "src/client/app/" : "src/app/client/") +
			"`, a feature's client code is `script.Parent.Parent.features.<feature>`, there once the feature has client code.",
	],
	[
		/not found in external type '(Model|Instance|Player|PlayerGui|Folder|Backpack)'/,
		"only instances in the project and world/ are typed. Reach what appears at runtime (a character's Humanoid, a mounted ScreenGui) with `WaitForChild` or `FindFirstChildOfClass` and check its class.",
	],
	[
		/Unknown require/,
		`\`${model.generator === "rogen" ? "rogen where" : "node .baseplate/tooling/scripts/where.ts"} <file>\` prints the require path of the module the file holds; client code reaches other client code from \`script\`.`,
	],
	[
		/could be nil|got '\w+\?'|Instance\?/,
		'check the value before using it: `if part and part:IsA("BasePart") then`, or `local x = maybe or default`.',
	],
	[
		/got '[^']*\b(true|false)\b[^']*'/,
		"an `a and b and c` chain keeps every operand's type: narrow with `if` statements instead.",
	],
];
const hints = (lines: string[]) =>
	HINTS.filter(([pattern]) => lines.some((line) => pattern.test(line))).map(([, hint]) => hint);

const run = spawn.sync(
	"luau-lsp",
	[
		"analyze",
		// The solver .vscode/settings.json pins: jest-lua 3.10's types reject every test under the new one.
		"--flag:LuauSolverV2=false",
		"--platform=roblox",
		`--settings=${path.join(ROOT, ".vscode", "settings.json")}`,
		"--sourcemap=sourcemap.json",
		`--definitions=@roblox=${definitions}`,
		`--base-luaurc=${path.join(ROOT, ".luaurc")}`,
		"--ignore=**/Packages/**",
		"--ignore=**/ServerPackages/**",
		"--ignore=**/DevPackages/**",
		"--ignore=**/node_modules/**",
		...ignored,
		...sources,
	],
	{ encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
);
if (run.error) {
	console.error(`luau-lsp: ${run.error.message}`);
	process.exit(1);
}
// Only the problems, each once, with paths from the repo root: luau-lsp also logs what it loads.
const problems = [
	...new Set(
		`${run.stdout}${run.stderr}`
			.split(/\r?\n/)
			.filter((line) => line.trim() !== "" && !/^\[(INFO|WARN)\]/.test(line))
			// luau-lsp prints a file as it was given, absolute or from here (in a place's folder, src/...).
			.map((line) =>
				line.replace(/^(?![A-Za-z]:|[\\/])\S+?\.luau?(?=[\s(])/, (file) => path.relative(ROOT, path.resolve(file))),
			)
			.map((line) => line.replace(`${path.resolve(ROOT)}${path.sep}`, "")),
	),
];
for (const problem of problems) console.log(problem);
for (const hint of hints(problems)) console.log(`Hint: ${hint}`);
// luau-lsp exits 0 when it can't read its settings; any line left is a problem.
process.exit(problems.length > 0 ? 1 : (run.status ?? 1));

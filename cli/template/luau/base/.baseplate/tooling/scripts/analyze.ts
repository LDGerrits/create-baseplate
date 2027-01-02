import fs from "node:fs";
import path from "node:path";
// cross-spawn finds luau-lsp on Windows without a shell, which would split paths with spaces.
import spawn from "cross-spawn";
import { gameModel, gameProjectOf, gameRoot } from "../lib/game.ts";
import { analyzeFolder, fromRoot } from "../lib/luau-lsp.ts";
import { isReadOnlyError, luauFilesIn, setsReadOnly } from "../lib/read-only.ts";
import { ROBLOX_TYPES } from "./luau-types.ts";

const root = process.env.ROOT ?? process.cwd();
const ROOT = analyzeFolder(root);
process.chdir(path.join(ROOT, path.relative(root, process.cwd())));
const definitions = path.join(ROOT, ROBLOX_TYPES);
if (!fs.existsSync(definitions)) {
	console.error("Roblox's types for luau-lsp are missing: run `mise run generate`.");
	process.exit(1);
}
const tooling = process.argv[2] === "--tooling";
const model = gameModel(ROOT);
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
const gameProject = gameProjectOf(gameRoot(), path.relative(gameRoot(), process.cwd()).replaceAll("\\", "/") || ".");
const project = (fs.existsSync(gameProject) ? JSON.parse(fs.readFileSync(gameProject, "utf8")) : {}) as {
	globIgnorePaths?: string[];
};
// luau-lsp matches its globs against paths from here, as the project file's are.
const ignored = (project.globIgnorePaths ?? []).map((glob) => `--ignore=${glob}`);

const HINTS: [RegExp, string][] = [
	[
		/not found in external type 'StarterPlayer'/,
		"client code is copied into StarterPlayerScripts, so drop one `.Parent`: from a file directly in `src/client/`, an area's client code is `script.Parent.<area>`, there once the area has client code.",
	],
	[
		/not found in external type '(Model|Instance|Player|PlayerGui|Folder|Backpack)'/,
		"only instances in the project and world/ are typed. Reach what appears at runtime (a character's Humanoid, a mounted ScreenGui) with `WaitForChild` or `FindFirstChildOfClass` and check its class.",
	],
	[
		/Unknown require/,
		`\`node .baseplate/tooling/scripts/where.ts <file>\` prints the require path of the module the file holds; client code reaches other client code from \`script\`.`,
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
function hints(lines: string[]): string[] {
	const packages = lines.flatMap(
		(line) => /^(.*\(\d+,)\d+\): \w+: Unknown require: \S*Packages\//.exec(line)?.[1] ?? [],
	);
	const others = lines.filter((line) => !packages.some((place) => line.startsWith(place)));
	return [
		...(packages.length > 0 ? ["a package has to be listed in wally.toml; then run `mise run install`."] : []),
		...HINTS.filter(([pattern]) => others.some((line) => pattern.test(line))).map(([, hint]) => hint),
	];
}

const analyze = (files: string[], newSolver: boolean) =>
	spawn.sync(
		"luau-lsp",
		[
			"analyze",
			`--flag:LuauSolverV2=${newSolver}`,
			"--platform=roblox",
			// .vscode/settings.json holds no comments: luau-lsp can't read them. Without its
			// `luau-lsp.diagnostics.strictDatamodelTypes`, `game`, `script` and `workspace` are untyped.
			`--settings=${path.join(ROOT, ".vscode", "settings.json")}`,
			"--sourcemap=sourcemap.json",
			`--definitions=@roblox=${definitions}`,
			`--base-luaurc=${path.join(ROOT, ".luaurc")}`,
			"--ignore=**/Packages/**",
			"--ignore=**/ServerPackages/**",
			"--ignore=**/DevPackages/**",
			"--ignore=**/node_modules/**",
			...ignored,
			...files,
		],
		{ encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
	);
const linesOf = ({ stdout, stderr }: { stdout: string; stderr: string }) =>
	`${stdout}${stderr}`
		.split(/\r?\n/)
		.filter((line) => line.trim() !== "" && !/^\[(INFO|WARN)\]/.test(line))
		.map((line) => fromRoot(line, ROOT));

// The solver .vscode/settings.json pins: Vide's and Remo's types reject correct code under the new one.
const run = analyze(sources, false);
if (run.error) {
	console.error(`luau-lsp: ${run.error.message}`);
	process.exit(1);
}
// Only the new solver knows that a property can't be set, so it looks at the files that may set one.
const setting = tooling ? [] : luauFilesIn(sources).filter((file) => setsReadOnly(fs.readFileSync(file, "utf8")));
const refused = setting.length === 0 ? [] : linesOf(analyze(setting, true)).filter(isReadOnlyError);
const problems = [...new Set([...linesOf(run), ...refused])];
for (const problem of problems) console.log(problem);
for (const hint of hints(problems)) console.log(`Hint: ${hint}`);
if (run.status !== 0 && run.status !== 1) {
	console.error(`[ERROR] luau-lsp stopped before it finished (${run.signal ?? `exit ${run.status}`}).`);
	process.exit(2);
}
// luau-lsp exits 0 when it can't read its settings; any line left is a problem.
process.exit(problems.length > 0 ? 1 : run.status);

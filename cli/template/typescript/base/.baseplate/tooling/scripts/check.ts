import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CHECK_RECORD, partId, readRecord, stateId, writeRecord } from "../hooks/fingerprint.ts";
import { gameModel, gameRoot, gameSettings, mappedIn } from "../hooks/game.ts";
import { hintsFor } from "../hooks/hints.ts";
import { NEVER_OFF } from "./baseline.ts";
import { ALL_RULES, readCheckOff, readRules, turnedOffSinceCommit } from "./rules.ts";

const deps = spawnSync("mise", ["run", "--quiet", "deps"], {
	cwd: gameRoot(),
	encoding: "utf8",
	stdio: process.argv.includes("--quiet") ? "pipe" : "inherit",
	shell: process.platform === "win32",
});
if (deps.status !== 0) {
	console.error(
		`✗ deps: mise run deps failed\n${deps.error?.message ?? ""}${deps.stdout ?? ""}${deps.stderr ?? ""}`.trim(),
	);
	process.exit(1);
}
const { default: spawn } = await import("cross-spawn");

interface Step {
	name: string;
	command: string;
	needs: string[];
	fixCommand?: string;
	format?: boolean;
	tooling?: boolean;
	/** Checks Baseplate's own tooling (its types, tests and Luau), which only a starter game carries the sources of. */
	ownTooling?: boolean;
	warm?: boolean;
	/** Why the game has no use for this step, which leaves it out of the check. */
	off?: string;
}

function workflows() {
	const folder = path.join(gameRoot(), ".github", "workflows");
	const names = fs.existsSync(folder) ? fs.readdirSync(folder).filter((name) => /\.ya?ml$/.test(name)) : [];
	return names.map((name) => `".github/workflows/${name}"`).join(" ");
}

// The model reads the project file Rogen writes, which a fresh clone doesn't have yet: generate
// runs before the steps are chosen.
const generating = performance.now();
const generated = spawnSync("mise", ["run", "--quiet", "--skip-deps", "generate"], {
	cwd: gameRoot(),
	encoding: "utf8",
	shell: process.platform === "win32",
});
const generateSeconds = ((performance.now() - generating) / 1000).toFixed(1);
if (generated.status !== 0) {
	const text = `${generated.error?.message ?? ""}${generated.stdout}${generated.stderr}`.trim();
	console.log(`✗ generate (${generateSeconds}s): mise run --quiet --skip-deps generate\n${text}\n`);
	console.log(`✗ ${process.argv.includes("--ci") ? "ci" : "check"} failed in ${generateSeconds}s: generate`);
	process.exit(1);
}
const model = gameModel(gameRoot());
// A starter game ships its tools' configs, and a missing one would turn its step off: that fails the
// check, naming the file. Another project has only the configs it chose.
const missingConfigs = model.starter
	? (
			[
				["stylua.toml", model.tools.stylua],
				["biome.json", model.tools.biome],
				["selene.toml", model.tools.selene],
				["eslint.config.ts", model.tools.eslint],
			] as const
		).flatMap(([file, there]) => (there ? [] : [file]))
	: [];
if (missingConfigs.length > 0) {
	console.log(
		`✗ ${process.argv.includes("--ci") ? "ci" : "check"} failed: this game's starter files are missing: ${missingConfigs.join(", ")}. Without them the check would skip what they configure; restore them (git checkout -- <file>).`,
	);
	process.exit(1);
}
const steps: Step[] = [
	{
		name: "stylua",
		command: "node .baseplate/tooling/scripts/luau.ts stylua",
		fixCommand: "node .baseplate/tooling/scripts/luau.ts stylua --fix",
		needs: ["generate"],
		format: true,
		off: model.tools.stylua ? undefined : "no stylua.toml",
	},
	{
		name: "format",
		command: "biome ci .",
		fixCommand: "biome check --write --no-errors-on-unmatched .",
		needs: ["generate", "stylua"],
		format: true,
		off: model.tools.biome ? undefined : "no biome.json",
	},
	{ name: "compile", command: "mise run --quiet --skip-deps compile", needs: ["format"] },
	// Tests named so they never run, and services nothing starts.
	{ name: "sources", command: "node .baseplate/tooling/scripts/check-sources.ts", needs: ["format"] },
	// A project that keeps a Rokit, Aftman or Foreman file besides mise.toml: the two must pin alike.
	...(model.toolManager === undefined
		? []
		: [{ name: "pins", command: "node .baseplate/tooling/scripts/check-pins.ts", needs: ["generate"] }]),
	// Fails on a file in assets/ that isn't uploaded yet: `mise run assets` uploads it.
	...(gameSettings(gameRoot()).assets
		? [{ name: "assets", command: "node .baseplate/tooling/scripts/assets.ts --check", needs: ["format"] }]
		: []),
	{
		name: "agent-files",
		command: "node .baseplate/tooling/scripts/agent-files.ts --check",
		needs: ["format"],
		off: fs.existsSync(path.join(gameRoot(), ".baseplate", "agent-files.json")) ? undefined : "no agent files recorded",
	},
	// The tooling's own TypeScript, by path: a `tsc` earlier on the PATH may be the game's, another version.
	{
		name: "tooling-types",
		command:
			"node .baseplate/tooling/packages/starter/node_modules/typescript/bin/tsc -p .baseplate/tooling/tsconfig.json",
		needs: ["format"],
		tooling: true,
		ownTooling: true,
	},
	// The workflows in .github/workflows: expressions, job and step names, the actions' inputs. Named
	// one by one: with none named, actionlint looks for them through git, and the game may not be a repo.
	{
		name: "workflows",
		command: `actionlint ${workflows()}`,
		needs: ["format"],
		tooling: true,
		off: workflows() === "" ? "no workflows" : undefined,
	},
	{
		name: "tooling-tests",
		command:
			'node --test --test-reporter=dot ".baseplate/tooling/hooks/*.test.ts" ".baseplate/tooling/scripts/*.test.ts"',
		needs: ["format"],
		tooling: true,
		ownTooling: true,
	},
	// In a multi-place game, the shared code alone, so it can't lean on one place's own code or map.
	{
		name: "shared-types",
		command:
			'node .baseplate/tooling/scripts/each-place.ts --if-multi "node {root}/node_modules/typescript/bin/tsc --noEmit -p tsconfig.json"',
		needs: ["compile"],
	},
	// Rogen checks the compiled Luau too: without out/ it reports every source folder as empty.
	...(model.generator === "rogen"
		? [
				{
					name: "rogen",
					command: 'node .baseplate/tooling/scripts/each-place.ts --parallel "rogen check"',
					needs: ["compile"],
				},
			]
		: []),
	// After compile: the sourcemap holds the compiled TypeScript, which Luau modules may require.
	{ name: "luau-lsp", command: "node .baseplate/tooling/scripts/luau.ts analyze", needs: ["compile"] },
	{
		name: "luau-lsp-tooling",
		command: "node .baseplate/tooling/scripts/luau.ts analyze --tooling",
		needs: ["compile"],
		tooling: true,
		ownTooling: true,
	},
	{
		name: "selene",
		command: "node .baseplate/tooling/scripts/luau.ts selene",
		needs: ["format"],
		off: model.tools.selene ? undefined : "no selene.toml",
	},
	// No --cache: type-aware rules depend on other files, which the cache doesn't track.
	{
		name: "lint",
		command: "node .baseplate/tooling/scripts/lint.ts --wait",
		fixCommand: "node .baseplate/tooling/scripts/lint.ts --wait --fix",
		needs: ["format"],
		warm: true,
		off: model.tools.eslint
			? undefined
			: "no eslint.config, so the sides of imports weren't checked; check-place still covers the built place",
	},
	{
		name: "place",
		command: `node .baseplate/tooling/scripts/each-place.ts --parallel "mkdir build" "rojo build {game} --output build/game.rbxl" "lune run {root}/.baseplate/tooling/scripts/check-place build/game.rbxl {place} ${model.places.map((place) => `${place.name}=${mappedIn({ ...model, places: [place], codeProject: place.codeProject })}`).join(",")}" "lune run {root}/.baseplate/tooling/scripts/check-world build/game.rbxl"${gameSettings(gameRoot()).managed === "full" ? ' "lune run {root}/.baseplate/tooling/scripts/release-place build/game.rbxl build/release.rbxl"' : ""}`,
		needs: ["compile"],
	},
	{
		name: "test",
		command:
			'node .baseplate/tooling/scripts/each-place.ts --parallel "node {root}/.baseplate/tooling/scripts/test.ts"',
		needs: ["compile"],
		off: model.hasSpecs || model.hasE2E ? undefined : "no specs",
	},
	{
		name: "ui",
		command:
			'node .baseplate/tooling/scripts/each-place.ts --parallel "node {root}/.baseplate/tooling/scripts/ui.ts --check"',
		needs: ["compile"],
		off: model.hasStories ? undefined : "no stories",
	},
];

// Steps the record's check.off turns off, each with its reason. `--include-off` runs them
// anyway, to see what they report.
const recordedOff = process.argv.includes("--include-off") ? {} : readCheckOff();
// compile makes the Luau the other steps check (the place, the type-check, the tests): without it they would
// pass on a stale out/, so a project whose TypeScript doesn't compile fails the check until it does.
const impossibleOff = Object.keys(recordedOff).filter((name) => NEVER_OFF.has(name));
if (impossibleOff.length > 0) {
	console.log(
		`✗ ${process.argv.includes("--ci") ? "ci" : "check"} failed: .baseplate/project.json's check.off turns off ${impossibleOff.join(", ")}, which can't be turned off: the steps after it check what it compiles, and would pass on the output of an earlier compile. Fix what it reports and delete the entry.`,
	);
	process.exit(1);
}
const unknownOff = Object.keys(recordedOff).filter((name) => !steps.some((step) => step.name === name));
if (unknownOff.length > 0) {
	console.log(
		`✗ ${process.argv.includes("--ci") ? "ci" : "check"} failed: .baseplate/project.json's check.off names ${unknownOff.join(", ")}, which the check has no step for here. Its steps: ${steps.map((step) => step.name).join(", ")}. Delete the entry.`,
	);
	process.exit(1);
}
// What the record turns off must be what the user committed: an agent can edit the file in ways the guard
// doesn't see (a script, `npm pkg set`), and this is where it is caught. `baseline.ts`, which adopt runs,
// writes the first entries, which the first commit records.
const sinceCommit: { added: string[]; note?: string } = process.argv.includes("--baseline")
	? { added: [] }
	: turnedOffSinceCommit(gameRoot());
if (sinceCommit.added.length > 0) {
	console.log(
		`✗ ${process.argv.includes("--ci") ? "ci" : "check"} failed: .baseplate/project.json turns off ${sinceCommit.added.join(", ")}, which the last commit doesn't. Only the user turns off steps and rules, and commits that change themselves: if you didn't mean to, restore it (\`git checkout -- .baseplate/project.json\`), fix what the step or rule reports, and tell the user.`,
	);
	process.exit(1);
}
for (const step of steps) {
	const why = recordedOff[step.name];
	if (why !== undefined && step.off === undefined) step.off = why;
}

const toolingFile = (file: string) =>
	!file.includes("/") ||
	/^(\.baseplate\/tooling|\.agents|\.claude|\.codex|\.cursor|\.gemini|\.github\/workflows)\//.test(file);
const TOOLING_RECORD = "check-tooling-passed";

const words = (command: string) => [...command.matchAll(/"([^"]*)"|(\S+)/g)].map((match) => match[1] ?? match[2] ?? "");

interface Outcome {
	step: Step;
	ok: boolean;
	output: string;
	seconds: number;
	skipped?: string;
}

interface Started {
	done: Promise<Outcome>;
	go: () => void;
	cancel: () => void;
}

function start(step: Step): Started {
	let since = performance.now();
	let go = () => {};
	let cancel = () => {};
	const done = new Promise<Outcome>((resolve) => {
		const [command = "", ...args] = words(step.command);
		let output = "";
		const done = (ok: boolean) => resolve({ step, ok, output, seconds: (performance.now() - since) / 1000 });
		const child = spawn(command, args, { cwd: ROOT, stdio: [step.warm === true ? "pipe" : "ignore", "pipe", "pipe"] });
		// A warm step that already exited (its startup failed) has no input left to write to.
		child.stdin?.on("error", () => {});
		go = () => {
			since = performance.now();
			child.stdin?.end("go\n");
		};
		cancel = () => child.stdin?.end();
		const take = (chunk: Buffer) => {
			output += chunk.toString("utf8");
		};
		child.stdout?.on("data", take);
		child.stderr?.on("data", take);
		child.on("error", (error) => {
			output += `${command}: ${error.message}\n`;
			done(false);
		});
		child.on("close", (code) => done(code === 0));
	});
	return { done, go, cancel };
}

const ROOT = gameRoot();
const ci = process.argv.includes("--ci");
const verbose = process.argv.includes("--verbose");
const STEP_LINES = 40;
const everything = process.argv.includes("--all") || (process.env.CI ?? "") !== "";

const SOURCES = [...new Set(["src", "tests", "projects", ...model.roots, ...model.tests])];
const GENERATED_SOURCE =
	/(^|\/)(world\.d\.ts|[^/]*\.project\.json|sourcemap\.json)$|(^|\/)(node_modules|out|include|build|dist|Packages|ServerPackages|DevPackages)\//;
function sourceHashes(): Map<string, string> {
	const hashes = new Map<string, string>();
	const walk = (dir: string) => {
		let entries: fs.Dirent[];
		try {
			entries = fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			const relative = `${dir}/${entry.name}`;
			if (GENERATED_SOURCE.test(entry.isDirectory() ? `${relative}/` : relative)) continue;
			if (entry.isDirectory()) walk(relative);
			else if (entry.isFile()) {
				try {
					hashes.set(
						relative,
						createHash("sha256")
							.update(fs.readFileSync(path.join(ROOT, relative)))
							.digest("hex"),
					);
				} catch {}
			}
		}
	};
	for (const dir of SOURCES) walk(dir);
	return hashes;
}

const before = ci ? undefined : sourceHashes();
const fixedRules = path.join(os.tmpdir(), `baseplate-fixed-${process.pid}.txt`);
process.env.BASEPLATE_FIXED_RULES = fixedRules;
const started = performance.now();
const used = steps.filter((step) => step.off === undefined && (model.starter || step.ownTooling !== true));
const notRun = steps.flatMap((step) => (step.off === undefined ? [] : [`${step.name} (${step.off})`]));
// A step that waits for one left out waits for what that one waited for.
const needsOf = (names: string[]): string[] =>
	names.flatMap((name) => {
		if (name === "generate") return [];
		const step = steps.find((one) => one.name === name);
		return step === undefined || step.off === undefined ? [name] : needsOf(step.needs);
	});
const list = used.map((step) => ({
	...step,
	needs: needsOf(step.needs),
	command: (!ci && !process.argv.includes("--include-off") && step.fixCommand) || step.command,
}));

const outcomes = new Map<string, Outcome>();
const running = new Map<string, Promise<void>>();
const warm = new Map(list.filter((step) => step.warm === true).map((step) => [step.name, start(step)]));
let formatted: { files?: string; tooling?: string } | undefined;
let toolingUnchanged = false;

function noteFormatted() {
	if (formatted !== undefined) return;
	const files = stateId(ROOT, "files");
	const tree = files === undefined ? undefined : partId(ROOT, files, toolingFile);
	formatted = { files, tooling: tree };
	toolingUnchanged = !everything && tree !== undefined && readRecord(ROOT, TOOLING_RECORD) === tree;
}

await new Promise<void>((finish) => {
	const settle = () => {
		for (const step of list) {
			if (outcomes.has(step.name) || running.has(step.name)) continue;
			const needs = step.needs.map((need) => outcomes.get(need));
			if (needs.some((need) => need === undefined)) continue;
			if (needs.some((need) => need?.ok !== true)) {
				warm.get(step.name)?.cancel();
				outcomes.set(step.name, { step, ok: false, output: "", seconds: 0, skipped: "a step it needs failed" });
				continue;
			}
			if (step.tooling === true && toolingUnchanged) {
				warm.get(step.name)?.cancel();
				outcomes.set(step.name, {
					step,
					ok: true,
					output: "",
					seconds: 0,
					skipped: "tooling unchanged since it last passed",
				});
				continue;
			}
			const launched = warm.get(step.name) ?? start(step);
			launched.go();
			running.set(
				step.name,
				launched.done.then((outcome) => {
					outcomes.set(step.name, outcome);
					if (
						list.some((one) => one.format === true) &&
						list.every((one) => one.format !== true || outcomes.get(one.name)?.ok === true)
					)
						noteFormatted();
					running.delete(step.name);
					settle();
				}),
			);
		}
		if (running.size === 0) finish();
	};
	settle();
});

if (before !== undefined) {
	const after = sourceHashes();
	const fixed = [...after]
		.filter(([file, hash]) => before.has(file) && before.get(file) !== hash)
		.map(([file]) => file);
	if (fixed.length > 0) {
		const rules = fs.existsSync(fixedRules)
			? [...new Set(fs.readFileSync(fixedRules, "utf8").split("\n").filter(Boolean))]
			: [];
		console.log(`Fixed formatting or lint in: ${fixed.join(", ")}`);
		if (rules.length > 0) console.log(`ESLint rules fixed: ${rules.join(", ")}`);
	}
}
fs.rmSync(fixedRules, { force: true });
// What the check saw: the files as formatting left them, unless something changed them after.
const after = stateId(ROOT, "files");
const files: { state: "unknown" } | { state: "settled"; id: string } | { state: "changed" } =
	formatted?.files === undefined
		? { state: "unknown" }
		: formatted.files === after
			? { state: "settled", id: formatted.files }
			: { state: "changed" };
if (files.state === "changed" && !ci && process.env.BASEPLATE_CHECK_AGAIN === undefined) {
	const again = spawnSync(process.execPath, process.argv.slice(1), {
		stdio: "inherit",
		env: { ...process.env, BASEPLATE_CHECK_AGAIN: "1" },
	});
	process.exit(again.status ?? 1);
}
const failed = list.filter((step) => outcomes.get(step.name)?.ok !== true);
const seconds = ((performance.now() - started) / 1000).toFixed(1);
for (const step of list) {
	const outcome = outcomes.get(step.name);
	if (outcome === undefined) continue;
	if (outcome.skipped !== undefined) {
		if (verbose) console.log(`- ${step.name}: skipped, ${outcome.skipped}`);
		continue;
	}
	if (!outcome.ok || verbose) {
		console.log(`${outcome.ok ? "✓" : "✗"} ${step.name} (${outcome.seconds.toFixed(1)}s): ${step.command}`);
		const text = outcome.output.trim();
		const lines = text.split("\n");
		const shown = ci || verbose || lines.length <= STEP_LINES ? text : lines.slice(0, STEP_LINES).join("\n");
		const more = lines.length - STEP_LINES;
		if (text !== "") {
			console.log(
				`${shown}${shown === text ? "" : `\n… ${more} more lines: run \`${step.command}\` for all of them`}\n`,
			);
		}
	}
}
const blocked = failed.filter((step) => outcomes.get(step.name)?.skipped !== undefined).map((step) => step.name);
const own = failed.filter((step) => !blocked.includes(step.name)).map((step) => step.name);
// `--failed <file>`: which steps failed, for baseline.ts, which turns off those that failed on the project's own code.
const failedAt = process.argv.indexOf("--failed");
if (failedAt !== -1 && process.argv[failedAt + 1] !== undefined) {
	fs.writeFileSync(process.argv[failedAt + 1] as string, JSON.stringify({ failed: own, blocked }));
}
if (failed.length > 0) {
	const hints = hintsFor(failed.map((step) => outcomes.get(step.name)?.output ?? "").join("\n"), mappedIn(model));
	if (hints.length > 0) console.log(`${hints.join("\n")}\n`);
	console.log(
		`✗ ${ci ? "ci" : "check"} failed in ${seconds}s: ${own.join(", ")}${blocked.length > 0 ? ` (not run: ${blocked.join(", ")})` : ""}`,
	);
	process.exit(1);
}

if (files.state === "changed" && !ci) {
	console.log("✗ check: files changed while it ran, so it saw none of them whole; run it again.");
	process.exit(1);
}
if (files.state === "settled") {
	writeRecord(ROOT, CHECK_RECORD, files.id);
	if (formatted?.tooling !== undefined) writeRecord(ROOT, TOOLING_RECORD, formatted.tooling);
}
const { off: rulesOff, starter } = readRules();
const skipped = list.filter((step) => outcomes.get(step.name)?.skipped !== undefined).map((step) => step.name);
console.log(
	`✓ ${ci ? "ci" : "check"} passed in ${seconds}s (${list.length - skipped.length + 1} steps${notRun.length > 0 ? `; not run: ${notRun.join(", ")}` : ""}${skipped.length > 0 ? `; skipped, unchanged: ${skipped.join(", ")}` : ""}${rulesOff.size > 0 && (starter || rulesOff.size < ALL_RULES.length) ? `; rules off: ${[...rulesOff].join(", ")}${starter ? "" : " (not a starter game)"}` : ""}${sinceCommit.note !== undefined && Object.keys(recordedOff).length > 0 ? `; ${sinceCommit.note}` : ""})`,
);

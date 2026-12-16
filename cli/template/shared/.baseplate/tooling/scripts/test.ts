// A run fails on a non-zero exit, on any script error (r-engine counts errors from scripts other than the
// harness without failing the run), on reaching an engine member r-engine doesn't emulate, and, for an
// end-to-end test, when it never prints "@done". With --engine-specs it runs each *.engine.spec alone
// instead, to say which pass in r-engine now, and fails none.
import fs from "node:fs";
import path from "node:path";
import { runEngine, stoppedEarly } from "../lib/engine.ts";
import { gameModel, gameProjectOf, gameRoot } from "../lib/game.ts";
import { scriptsOf, sourceNamer, sourceOf } from "../lib/trace.ts";
import { e2eSelected, parseTestArgs, type TestArgs } from "./test-filter.ts";

// An end-to-end test runs on simulated time, so a long wait costs milliseconds: the limit only ends a
// test that never finishes. A timer longer than this is tested in a spec, with the time passed in.
const E2E_SECONDS = 300;

// r-engine reports this in every session whose place streams, whatever the game's code does, so it fails no run.
const SESSION_MEMBERS = [/^Workspace\.StreamingEnabled\b/];

// What every run prints, which says nothing about why one failed.
const NOISE = [...SESSION_MEMBERS, /Roblox API services available/];

interface Run {
	name: string;
	harness: string;
	args: string[];
	needsDone?: boolean;
}

interface EngineLine {
	message: string;
	kind: string;
	side?: string;
	trace?: string;
}

interface EngineSummary {
	status: string;
	failure?: string;
	errors: number;
	output?: EngineLine[];
	unemulated?: { member: string; first: string | null }[];
}

let filter: TestArgs;
try {
	filter = parseTestArgs(process.argv.slice(2));
} catch (error) {
	console.error(`✗ ${(error as Error).message}`);
	process.exit(2);
}
const model = gameModel();
const project =
	filter.project ?? gameProjectOf(gameRoot(), path.relative(gameRoot(), process.cwd()).replaceAll("\\", "/") || ".");
const scripts = scriptsOf(project);
const engineSpecs = filter.engineSpecs === true;
const specFiles = [...scripts.values()]
	.filter((file) => file.endsWith(".spec.luau") && file.endsWith(".engine.spec.luau") === engineSpecs)
	.sort();
const hasSpecs = specFiles.length > 0;

if (engineSpecs && !hasSpecs) {
	console.log("No engine specs to try.");
	process.exit(0);
}
if (hasSpecs && model.jest === undefined) {
	const where = model.codeProject ?? "the project file";
	console.log(
		model.language === "typescript"
			? `✗ jest: there are specs, but no Jest in the game. Run \`pnpm add -D @rbxts/jest @rbxts/jest-globals\` and mount \`node_modules/@rbxts-js\` under ReplicatedStorage.rbxts_include.node_modules in ${where}: \`"@rbxts-js": { "$path": "node_modules/@rbxts-js" }\`.`
			: `✗ jest: there are specs, but no Jest in the game. Add \`Jest = "jsdotlua/jest@=3.10.0"\` and \`JestGlobals = "jsdotlua/jest-globals@=3.10.0"\` to [dev-dependencies] in wally.toml, run \`wally install\`, and mount DevPackages in ${where}: \`"DevPackages": { "$path": "DevPackages" }\` under ReplicatedStorage.`,
	);
	process.exit(1);
}
const jestRun = (name: string, context: TestArgs): Run => ({
	name,
	harness: path.join(import.meta.dirname, "test/jest.luau"),
	args: [
		"--run-context",
		"server",
		// Jest loads each module from its Source, which a game script may not read: the harness
		// runs as Studio's command bar does.
		"--identity",
		"4",
		"--physics",
		"on",
		"--seconds",
		"60",
		"--context",
		JSON.stringify({ ...context, jest: model.jest, roots: model.testRoots }),
	],
});

const runs: Run[] = [
	...(hasSpecs ? [jestRun("jest", filter)] : []),
	...(fs.existsSync("tests/e2e") ? fs.readdirSync("tests/e2e") : [])
		.filter((file) => file.endsWith(".luau") && e2eSelected(`tests/e2e/${file}`, filter))
		.sort()
		.map((file) => ({
			name: `e2e/${path.basename(file, ".luau")}`,
			harness: path.join("tests/e2e", file),
			args: [
				"--run-context",
				"loopback",
				"--mode",
				"play",
				"--player",
				"Tester",
				"--physics",
				"on",
				"--seconds",
				String(E2E_SECONDS),
			],
			needsDone: true,
		})),
];
// r-engine loads each end-to-end test as ReplicatedStorage.RInterfaceFixtures.<name>.
for (const run of runs) {
	if (run.name.startsWith("e2e/"))
		scripts.set(`ReplicatedStorage.RInterfaceFixtures.${run.name.slice(4)}`, run.harness);
}

const withSources = sourceNamer(scripts);

const plain = (text: string) => text.replace(/\x1b\[[0-9;]*m/g, "");

const NOT_OURS = /rbxts_include|node_modules|_Index|DevPackages|\br-interface\.\w+:|RInterfaceFixtures\.jest\b/;
const FRAME = /^\s*\S+:\d+(\s|$)/;
const ownLines = (text: string) =>
	text
		.split("\n")
		.filter((line, index) => index === 0 || !(FRAME.test(line) && NOT_OURS.test(line)))
		.join("\n");

interface Outcome {
	output: EngineLine[];
	summary: EngineSummary;
	problems: string[];
	unemulated: string[];
	neverDone: boolean;
	seconds: string;
}

/** Runs one harness in r-engine; a string says why r-engine gave no summary. */
function execute(run: Run): Outcome | string {
	const started = performance.now();
	const engine = runEngine("r-engine", [
		"run",
		"--rojo",
		project,
		"--load-string",
		"--harness",
		run.harness,
		...run.args,
	]);
	const seconds = ((performance.now() - started) / 1000).toFixed(2);
	const stopped = stoppedEarly(engine, "r-engine");
	if (stopped !== undefined) return stopped;

	let summary: EngineSummary;
	try {
		summary = JSON.parse(engine.stdout);
	} catch {
		return engine.error === undefined
			? `r-engine printed no summary (exit ${engine.status})\n${engine.stderr.trim()}`
			: `couldn't start r-engine (${engine.error.message}); run the tests through mise: \`mise run test\``;
	}

	const output = summary.output ?? [];
	const neverDone =
		run.needsDone === true && summary.status !== "error" && !output.some((line) => line.message === "@done");
	const unemulated = (summary.unemulated ?? [])
		.filter((member) => !SESSION_MEMBERS.some((pattern) => pattern.test(member.member)))
		.map((u) =>
			u.first === null ? u.member : `${u.member} at ${withSources(u.first.replace(/^\[string "(.+)"\]/, "$1"))}`,
		);
	const problems = [
		engine.status !== 0 && `r-engine exited ${engine.status}`,
		summary.status === "error" && (summary.failure ?? "the harness failed"),
		summary.errors > 0 && `${summary.errors} script error(s)`,
		unemulated.length > 0 &&
			`reached what r-engine doesn't emulate (${unemulated.join(", ")}); test that in a *.engine.spec`,
		neverDone && `the test never printed "@done" in its ${E2E_SECONDS} simulated seconds`,
	].filter((problem): problem is string => typeof problem === "string");
	return { output, summary, problems, unemulated, neverDone, seconds };
}

// When one side fails an assert, the other usually times out waiting for it: say the cause.
const causeIn = (output: EngineLine[]) =>
	output.find((line) => line.kind === "error" && !/timed out|Jest: tests failed/i.test(line.message));

const jestCounts = (output: EngineLine[]) => {
	const line = output.find((entry) => entry.message.startsWith("@jest "));
	const counts = line ? /(\d+) passed, (\d+) failed/.exec(line.message) : null;
	return line && counts
		? { detail: line.message.slice("@jest ".length), passed: Number(counts[1]), failed: Number(counts[2]) }
		: undefined;
};

/**
 * Runs each engine spec alone in r-engine. One that passes, reaching nothing r-engine leaves out, can become
 * a plain spec; the rest still need Roblox. Fails none: an engine spec is expected to fail here.
 */
function tryEngineSpecs(): number {
	const picked = specFiles.filter(
		(file) => filter.testPathPattern === undefined || new RegExp(filter.testPathPattern).test(sourceOf(file)),
	);
	const passing: string[] = [];
	for (const file of picked) {
		const name = path.basename(file, ".luau");
		const shown = sourceOf(file);
		const outcome = execute(
			jestRun(shown, {
				engineSpecs: true,
				testPathPattern: `[/.]${name.replaceAll(".", "\\.")}$`,
				...(filter.testNamePattern === undefined ? {} : { testNamePattern: filter.testNamePattern }),
			}),
		);
		if (typeof outcome === "string") {
			console.log(`✗ ${shown}: ${outcome}`);
			continue;
		}
		const counts = jestCounts(outcome.output);
		if (outcome.problems.length === 0 && counts !== undefined && counts.passed > 0) {
			passing.push(shown);
			console.log(`✓ ${shown}: ${counts.detail} in r-engine (${outcome.seconds}s)`);
			continue;
		}
		const cause = causeIn(outcome.output);
		const why =
			outcome.unemulated.length > 0
				? `reaches what r-engine doesn't emulate: ${outcome.unemulated.join(", ")}`
				: cause !== undefined
					? withSources(plain(cause.message).split("\n")[0] ?? "")
					: counts === undefined || counts.passed + counts.failed === 0
						? "Jest found no test in it"
						: outcome.problems.join("; ");
		console.log(`· ${shown}: still needs Roblox (${why})`);
	}
	if (passing.length > 0)
		console.log(
			`\n${passing.length} engine spec(s) pass in r-engine now. If each still tests what it did in Roblox, rename it from *.engine.spec to *.spec, so \`mise run test\` runs it on every check.`,
		);
	return 0;
}

if (engineSpecs) process.exit(tryEngineSpecs());

const filtered = filter.testPathPattern !== undefined || filter.testNamePattern !== undefined;
if (runs.length === 0 && !model.multiPlace && !filtered) {
	console.log("No specs or end-to-end tests yet: add a <name>.spec beside the code, or tests/e2e/<feature>.luau.");
	process.exit(0);
}
let failed = 0;
let ran = 0;
for (const run of runs) {
	const outcome = execute(run);
	if (typeof outcome === "string") {
		failed++;
		console.log(`✗ ${run.name}: ${outcome}`);
		continue;
	}
	const { output, summary, problems, neverDone, seconds } = outcome;

	const counts = jestCounts(output);
	// Tests a name filter leaves out count as skipped in the total, so count what ran.
	ran += counts ? counts.passed + counts.failed : 1;
	if (problems.length === 0) {
		// A filter that picked an end-to-end test leaves Jest nothing to run.
		const nothing = filtered && counts !== undefined && counts.passed + counts.failed === 0;
		if (!nothing) console.log(`✓ ${run.name}: ${counts?.detail ?? "passed"} (${seconds}s)`);
		continue;
	}

	failed++;
	const cause = causeIn(output);
	console.log(`✗ ${run.name}: ${cause ? withSources(plain(cause.message).split("\n")[0] ?? "") : problems.join("; ")}`);
	for (const line of output) {
		if (line.message === "@done" || line.message.startsWith("@jest ") || line.message === "Jest: tests failed")
			continue;
		if (NOISE.some((pattern) => pattern.test(line.message))) continue;
		const side = line.side ? `[${line.side}] ` : "";
		const kind = line.kind === "print" ? "" : `${line.kind}: `;
		console.log(`  ${side}${kind}${withSources(ownLines(plain(line.message))).replaceAll("\n", "\n  ")}`);
		if (line.trace) console.log(`    ${withSources(ownLines(plain(line.trace)).trim()).replaceAll("\n", "\n    ")}`);
	}
	const timedOut =
		cause === undefined &&
		(output.some((line) => line.kind !== "print" && /timed out/i.test(line.message)) ||
			(summary.errors === 0 && neverDone));
	if (run.name.startsWith("e2e/") && timedOut) {
		console.log(
			`  An end-to-end test gets ${E2E_SECONDS} simulated seconds, which pass in a moment, so a wait longer than that never ends: shorten the interval for the test, or pass the time in (\`now\`) and test the long timer in a spec, rather than waiting for it.\n  If it waits on a touch or other physics instead: the tests run r-engine's physics, as \`mise run play\` does, which doesn't do all that Roblox's does. If it works in Studio, test it in an *.engine.spec, run in Roblox by \`mise run test:engine\`.`,
		);
	}
}

if (failed === 0 && ran === 0 && filtered && !model.multiPlace) {
	console.log("✗ No spec or end-to-end test matches the filter; `mise run test` runs them all.");
	process.exit(1);
}
process.exit(failed > 0 ? 1 : 0);

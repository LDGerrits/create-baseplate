// A run fails on a non-zero exit, on any script error (r-engine counts errors from scripts other than the
// harness without failing the run), on reaching an engine member r-engine doesn't emulate, and, for an
// end-to-end test, when it never ends. With --engine-specs it runs each *.engine.spec alone
// instead, to say which pass in r-engine now, and fails none. With --profile it runs the end-to-end tests
// alone, and says where the profiles of each one's client and server are.
import fs from "node:fs";
import path from "node:path";
import { stripVTControlCharacters as plain } from "node:util";
import { ENGINE_SECONDS, PROFILESTORE_NOISE, runEngine, stoppedEarly } from "../lib/engine.ts";
import { gameModel, gameProjectOf, gameRoot } from "../lib/game.ts";
import { scriptsOf, sourceNamer, sourceOf } from "../lib/trace.ts";
import { e2eSelected, jestPathPattern, parseTestArgs, type TestArgs } from "./test-filter.ts";
import {
	causeIn,
	type EngineLine,
	followsFrom,
	headline,
	JEST_FAILED,
	jestCounts,
	LOOPED,
	waitIn,
	withoutPassed,
} from "./test-report.ts";

// An end-to-end test runs on simulated time, so a long wait costs milliseconds: the limit only ends a
// test that never finishes. A timer longer than this is tested in a spec, with the time passed in.
const E2E_SECONDS = 300;
type Side = "client" | "server";
const profileOf = (file: string, side: Side) => path.join("build", "profile", path.basename(file, ".luau"), side);
const profiling = (file: string, side: Side) => ["--profile", "work,alloc", "--profile-out", profileOf(file, side)];

interface Run {
	name: string;
	harness: string;
	args: string[];
	/** An end-to-end test's own file. */
	test?: string;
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
const profile = filter.profile === true;
const specs = [...scripts].filter(
	([, file]) => file.endsWith(".spec.luau") && file.endsWith(".engine.spec.luau") === engineSpecs,
);
const specFiles = specs.map(([, file]) => file).sort();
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

const specFilter = { ...filter };
if (filter.testPathPattern !== undefined) {
	specFilter.testPathPattern = jestPathPattern(
		filter.testPathPattern,
		specs.map(([instance, file]) => [instance, sourceOf(file).replaceAll("\\", "/")]),
	);
}

const mountedAs = (test: string) => `${path.basename(test, ".luau")}.e2e`;
const e2eRun = (test: string, args: string[]): Run => ({
	name: `e2e/${path.basename(test, ".luau")}`,
	harness: path.join(import.meta.dirname, "test/e2e.luau"),
	test,
	args: [
		"--mount",
		`ReplicatedStorage/${mountedAs(test)}=${test}`,
		"--context",
		JSON.stringify({ test: mountedAs(test) }),
		"--mode",
		"play",
		"--physics",
		"on",
		"--seconds",
		String(E2E_SECONDS),
		...args,
	],
});

const shown = (file: string) => path.relative(process.env.ROOT ?? process.cwd(), path.resolve(file));
const runs: Run[] = [
	...(hasSpecs && !profile ? [jestRun("jest", specFilter)] : []),
	...(fs.existsSync("tests/e2e") ? fs.readdirSync("tests/e2e") : [])
		.filter(
			(file) =>
				file.endsWith(".luau") && e2eSelected(shown(path.join("tests/e2e", file)).replaceAll("\\", "/"), filter),
		)
		.sort()
		.map((file) => {
			const args = ["--run-context", "loopback", "--player", "Tester"];
			return e2eRun(path.join("tests/e2e", file), [...args, ...(profile ? profiling(file, "client") : [])]);
		}),
];
for (const { test } of runs) {
	if (test !== undefined) scripts.set(`ReplicatedStorage.${mountedAs(test)}`, test);
}

const withSources = sourceNamer(scripts);

const NOT_OURS = /rbxts_include|node_modules|_Index|DevPackages|\br-interface\.\w+:|RInterfaceFixtures\.(jest|e2e)\b/;
const FRAME = /^\s*\S+:\d+(\s|$)/;
// Where an end-to-end test is mounted says less than the file `withSources` puts after it.
const MOUNTED = /\S*(\bRInterfaceFixtures\.\S+|\.e2e):\d+ → /g;
const PHYSICS = /touch|physics|velocity|impulse|gravity|PivotTo|MoveTo/i;
const ownFrames = (text: string) =>
	text
		.split("\n")
		.filter((line) => !(FRAME.test(line) && NOT_OURS.test(line)))
		.join("\n");
const ownLines = (text: string) => {
	const [first = "", ...more] = text.split("\n");
	return [first, ...(more.length > 0 ? [ownFrames(more.join("\n"))] : [])].join("\n");
};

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
	// The specs run together in one engine, so a long suite gets longer.
	const limit = run.test !== undefined ? ENGINE_SECONDS : ENGINE_SECONDS + 5 * specFiles.length;
	const engine = runEngine(
		"r-engine",
		["run", "--rojo", project, "--load-string", "--harness", run.harness, ...run.args],
		limit,
	);
	const seconds = ((performance.now() - started) / 1000).toFixed(2);
	const stopped = stoppedEarly(engine, "r-engine", limit);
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
		run.test !== undefined && summary.status !== "error" && !output.some((line) => line.message === "@done");
	const unemulated = (summary.unemulated ?? []).map((u) =>
		u.first === null ? u.member : `${u.member} at ${withSources(u.first.replace(/^\[string "(.+)"\]/, "$1"))}`,
	);
	const problems = [
		summary.status === "error" && (summary.failure ?? "the harness failed"),
		summary.errors > 0 && (summary.errors === 1 ? "a script error" : `${summary.errors} script errors`),
		unemulated.length > 0 &&
			`reached what r-engine doesn't emulate (${unemulated.join(", ")}); test that in a *.engine.spec`,
		neverDone && `the test didn't end in its ${E2E_SECONDS} simulated seconds`,
	].filter((problem): problem is string => typeof problem === "string");
	if (engine.status !== 0 && problems.length === 0) problems.push(`r-engine exited ${engine.status}`);
	return { output, summary, problems, unemulated, neverDone, seconds };
}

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

/**
 * r-engine profiles only the client of a client and server pair (r-engine#161), so the test's server runs once
 * more, alone. What a client asks of it is missing there, and a test that waits for that stops early.
 */
function profileServer(test: string) {
	const outcome = execute(e2eRun(test, ["--run-context", "server", ...profiling(test, "server")]));
	const summary = (side: Side) => shown(path.join(profileOf(test, side), "summary.txt"));
	console.log(`  Where the client's script time went: ${summary("client")}`);
	if (typeof outcome === "string") {
		console.log(`  Couldn't profile the server: ${outcome}`);
		return;
	}
	console.log(`  Where the server's went, run again without the client: ${summary("server")}`);
	if (outcome.neverDone || outcome.summary.errors > 0 || outcome.summary.status === "error") {
		console.log(
			"  The test's server waits for its client, so that profile covers a part of it. To measure the server, write a test whose server does the work by itself.",
		);
	}
}

if (engineSpecs) process.exit(tryEngineSpecs());

const filtered = filter.testPathPattern !== undefined || filter.testNamePattern !== undefined;
if (runs.length === 0 && profile && !model.multiPlace) {
	console.log(
		"✗ --profile profiles an end-to-end test, and none matches: write one that does what you want to measure, in tests/e2e/.",
	);
	process.exit(1);
}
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
		if (profile && run.test !== undefined) profileServer(run.test);
		continue;
	}

	failed++;
	const named = (text: string) => withSources(text.trimEnd()).replace(MOUNTED, "");
	const told = (text: string) => named(ownLines(plain(text)));
	const frames = (text = "") => named(ownFrames(plain(text)).trimStart());
	const lead = causeIn(output) ?? waitIn(output);
	const side = (line: EngineLine) => (line.side ? `[${line.side}] ` : "");
	console.log(`✗ ${run.name}: ${told(headline(output, problems))}`);
	if (lead !== undefined) {
		const [, ...more] = lead.message.split("\n");
		for (const text of [frames(more.join("\n")), frames(lead.trace)])
			if (text !== "") console.log(`  ${side(lead)}${text.replaceAll("\n", "\n    ")}`);
		if (LOOPED.test(lead.message))
			console.log("  A script ran on without yielding: a loop needs a `task.wait()` in it, or an end it reaches.");
	}
	for (const line of withoutPassed(output)) {
		if (line === lead || line.message === "@done" || line.message.startsWith("@jest ") || line.message === JEST_FAILED)
			continue;
		if (PROFILESTORE_NOISE.test(line.message)) continue;
		if (followsFrom(lead, line)) {
			if (line.message !== lead?.message) console.log(`  ${side(line)}then ${told(line.message.split("\n")[0] ?? "")}`);
			continue;
		}
		const kind = line.kind === "print" ? "" : `${line.kind}: `;
		console.log(`  ${side(line)}${kind}${told(line.message).replaceAll("\n", "\n  ")}`);
		const trace = frames(line.trace);
		if (trace !== "") console.log(`    ${trace.replaceAll("\n", "\n    ")}`);
	}
	const waited = causeIn(output) === undefined && (lead !== undefined || (summary.errors === 0 && neverDone));
	if (run.test !== undefined && waited) {
		if (neverDone)
			console.log(
				`  An end-to-end test gets ${E2E_SECONDS} simulated seconds, which pass in a moment, so a wait longer than that never ends: shorten the interval for the test, or pass the time in (\`now\`) and test the long timer in a spec, rather than waiting for it.`,
			);
		if (PHYSICS.test(`${lead?.message}\n${fs.readFileSync(run.test, "utf8")}`))
			console.log(
				"  If it waits on a touch or other physics: the tests run r-engine's physics, as `mise run play` does, which doesn't do all that Roblox's does. If it works in Studio, test it in an *.engine.spec, run in Roblox by `mise run test:engine`.",
			);
	}
}

if (failed === 0 && ran === 0 && filtered) {
	console.log(
		model.multiPlace
			? "No spec or end-to-end test here matches the filter."
			: "✗ No spec or end-to-end test matches the filter; `mise run test` runs them all.",
	);
	process.exit(model.multiPlace ? 0 : 1);
}
process.exit(failed > 0 ? 1 : 0);

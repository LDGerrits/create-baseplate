// A run fails on a non-zero exit, on any script error (r-engine counts errors from scripts other than the
// harness without failing the run), on reaching an engine member r-engine doesn't emulate, and when the
// specs or an end-to-end test never end. With --engine-specs it runs each *.engine.spec alone
// instead, to say which pass in r-engine now, and fails none. With --profile it runs the end-to-end tests
// alone, and says where the profiles of each one's client and server are.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { stripVTControlCharacters as plain } from "node:util";
import { ENGINE_SECONDS, LOOP_ADVICE, LOOPED, PROFILESTORE_NOISE, runEngine, stoppedEarly } from "../lib/engine.ts";
import { gameModel, gameProjectOf, gameRoot } from "../lib/game.ts";
import { missingModule, staleOutput } from "../lib/stale-output.ts";
import { scriptsOf, sourceNamer, sourceOf } from "../lib/trace.ts";
import { takeMachineTurn } from "../lib/turns.ts";
import { looksAtAll, modulesRun, noteLooked, passesOf, specWork } from "../lib/unchanged.ts";
import { outOfTime, UNFINISHED } from "../lib/unfinished.ts";
import {
	divided,
	e2eSelected,
	enginesFor,
	inParts,
	jestPathPattern,
	noMatch,
	parseTestArgs,
	TEST_HELP,
	type TestArgs,
} from "./test-filter.ts";
import {
	asOneRun,
	causeIn,
	type EngineLine,
	failedBefore,
	followsFrom,
	headline,
	JEST_FAILED,
	jestCounts,
	lastSpec,
	passedSpecs,
	waitIn,
	withoutPassed,
	withoutWork,
} from "./test-report.ts";

// An end-to-end test runs on simulated time, so a long wait costs milliseconds: the limit only ends a
// test that never finishes. A timer longer than this is tested in a spec, with the time passed in.
const E2E_SECONDS = 300;
/** Specs share an engine and wait one after another. Jest ends a test after 5 s, so only a long suite needs more. */
const specSeconds = (files: number) => E2E_SECONDS + 30 * files;
type Side = "client" | "server";
const profileOf = (file: string, side: Side) => path.join("build", "profile", path.basename(file, ".luau"), side);
const profiling = (file: string, side: Side) => ["--profile", "work,alloc", "--profile-out", profileOf(file, side)];

interface Run {
	name: string;
	harness: string;
	args: string[];
	/** The simulated time it gets. */
	seconds: number;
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

const check = process.argv.includes("--check");
if (process.argv.includes("--help") || process.argv.includes("-h")) {
	console.log(TEST_HELP);
	process.exit(0);
}
let filter: TestArgs;
try {
	filter = parseTestArgs(process.argv.slice(2).filter((arg) => arg !== "--check"));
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
const filtered = filter.testPathPattern !== undefined || filter.testNamePattern !== undefined;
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
	seconds: specSeconds(specFiles.length),
	args: [
		"--run-context",
		"server",
		// Jest loads each module from its Source, which a game script may not read: the harness
		// runs as Studio's command bar does.
		"--identity",
		"4",
		"--physics",
		"on",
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
	seconds: E2E_SECONDS,
	args: [
		"--mount",
		`ReplicatedStorage/${mountedAs(test)}=${test}`,
		"--context",
		JSON.stringify({ test: mountedAs(test) }),
		"--mode",
		"play",
		"--physics",
		"on",
		...args,
	],
});

const shown = (file: string) => path.relative(process.env.ROOT ?? process.cwd(), path.resolve(file));
const fileOf = (instance: string) => (scripts.get(instance) ?? "").replaceAll("\\", "/");
/** For the check, the specs that can't have changed since they passed, and how to keep the passes of others. */
function specsUnchanged(): { skipped: Set<string>; pass: (passed: string[]) => void } {
	const runs = check && !filtered && hasSpecs ? modulesRun(project) : undefined;
	if (runs === undefined) return { skipped: new Set(), pass: () => {} };
	const passes = passesOf(gameRoot(), "specs");
	const names = specs.map(([instance]) => instance);
	const skipped = new Set(names.filter((name) => !looksAtAll() && passes.has(runs.idOf(fileOf(name)) ?? "")));
	noteLooked("specs", names.length - skipped.size, names.length, "spec files");
	return { skipped, pass: (passed) => passes.add(runs.unmoved(passed.map(fileOf))) };
}

const { skipped, pass } = specsUnchanged();
const running = specs.map(([instance]) => instance).filter((instance) => !skipped.has(instance));
/** Each place runs in its own folder, and worktrees share what is kept. */
const keyOf = (instance: string) => path.relative(gameRoot(), path.resolve(fileOf(instance))).replaceAll("\\", "/");
const kept = filtered || !hasSpecs ? undefined : specWork(gameRoot());
const work = new Map<string, number>();
for (const instance of running) {
	const cost = kept?.of.get(keyOf(instance));
	if (cost !== undefined) work.set(instance, cost);
}
const engines = filtered ? 1 : enginesFor(running, work, os.availableParallelism(), (process.env.CI ?? "") !== "");
const JEST = "jest";
const parts =
	engines === 1 && skipped.size === 0
		? [specFilter]
		: inParts(divided(running, engines, work), [...skipped]).map((part) => ({ ...specFilter, ...part }));
const runs: Run[] = [
	...(running.length > 0 && !profile ? parts.map((part) => jestRun(JEST, part)) : []),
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
	run: Run;
	output: EngineLine[];
	summary: EngineSummary;
	problems: string[];
	unemulated: string[];
	neverDone: boolean;
	/** Where the specs were when their time ran out. */
	stuck?: ReturnType<typeof lastSpec>;
	/** What each spec cost, by its path in the game. */
	work: Map<string, number>;
	seconds: string;
	/** What to say of a run that reached the limit on real time with nothing failed. */
	unfinished?: string;
	/** What the engine printed that failed or ran out of time, where several shared the specs. */
	at: EngineLine[];
}

/** Runs each harness in an engine of its own, side by side in one r-engine; the outcomes keep the runs' order. */
function execute(runs: Run[], workers?: number): Outcome[] {
	// The specs run together in one engine, so a long suite gets longer.
	const limitOf = (run: Run) => (run.test !== undefined ? ENGINE_SECONDS : ENGINE_SECONDS + 5 * specFiles.length);
	const jobs = runs.map((run) => ({
		id: run.name,
		args: [
			...["--rojo", project, "--load-string", "--harness", run.harness],
			...["--seconds", `${run.seconds}`, "--max-wall-seconds", `${limitOf(run)}`, "--max-script-timeouts", "1"],
			...run.args,
		],
	}));
	const limit = runs.reduce((sum, run) => sum + limitOf(run), 0);
	const engine = runEngine("r-engine", ["run", "--batch", "-"], limit, JSON.stringify({ workers, jobs }));
	let results: { code: number; wallSeconds?: number; error?: string; summary?: EngineSummary }[];
	try {
		results = JSON.parse(engine.stdout).results;
	} catch {
		const stopped = stoppedEarly(engine, "r-engine", limit);
		const why =
			stopped?.why ??
			(engine.error === undefined
				? `r-engine printed no summary (exit ${engine.status})\n${engine.stderr.trim()}`
				: `couldn't start r-engine (${engine.error.message}); run the tests through mise: \`mise run test\``);
		console.log(`✗ ${why}`);
		process.exit(stopped?.code ?? 1);
	}
	return runs.map((run, index) => {
		const { code = 1, wallSeconds = 0, error, summary: given } = results[index] ?? {};
		const summary = given ?? { status: "error", failure: error ?? "r-engine gave no summary", errors: 0 };
		const [output, work] = withoutWork(summary.output ?? []);
		const ended =
			run.test === undefined ? jestCounts(output) !== undefined : output.some((line) => line.message === "@done");
		const neverDone = summary.status !== "error" && !ended;
		const unemulated = (summary.unemulated ?? []).map((u) =>
			u.first === null ? u.member : `${u.member} at ${withSources(u.first.replace(/^\[string "(.+)"\]/, "$1"))}`,
		);
		const problems = [
			summary.status === "error" && (summary.failure ?? "the harness failed"),
			summary.errors > 0 && (summary.errors === 1 ? "a script error" : `${summary.errors} script errors`),
			unemulated.length > 0 &&
				`reached what r-engine doesn't emulate (${unemulated.join(", ")}); test that in a *.engine.spec`,
			neverDone &&
				(run.test === undefined
					? `the specs didn't end in their ${run.seconds} simulated seconds`
					: `the test didn't end in its ${run.seconds} simulated seconds`),
		].filter((problem): problem is string => typeof problem === "string");
		if (code !== 0 && problems.length === 0) problems.push(`r-engine exited ${code}`);
		const capped = code === UNFINISHED || /reached its wall-clock cap/.test(`${error}${summary.failure}`);
		const unfinished = capped && !failedBefore(output) ? outOfTime(run.name, limitOf(run)) : undefined;
		return {
			run,
			output,
			summary,
			problems,
			unemulated,
			neverDone,
			stuck: neverDone && run.test === undefined ? lastSpec(output) : undefined,
			work,
			seconds: wallSeconds.toFixed(2),
			unfinished,
			at: output,
		};
	});
}

/** The engines that shared the specs, as the one run they are to whoever reads this. */
function together(outcomes: Outcome[]): Outcome[] {
	const shared = outcomes.filter(({ run }) => run.name === JEST);
	const [first] = shared;
	if (first === undefined || shared.length === 1) return outcomes;
	const output = asOneRun(shared.map((one) => one.output));
	const lead = causeIn(output) ?? waitIn(output);
	const wrong = shared.filter((one) => one.problems.length > 0);
	const failed = wrong.filter((one) => one.unfinished === undefined);
	const all = <T>(of: (one: Outcome) => T[]) => [...new Set(shared.flatMap(of))];
	return [
		{
			...first,
			output,
			summary: {
				...first.summary,
				status: wrong[0]?.summary.status ?? first.summary.status,
				errors: shared.reduce((sum, one) => sum + one.summary.errors, 0),
			},
			problems: all((one) => one.problems),
			unemulated: all((one) => one.unemulated),
			neverDone: shared.some((one) => one.neverDone),
			stuck: shared.find((one) => one.stuck !== undefined)?.stuck,
			seconds: Math.max(...shared.map((one) => Number(one.seconds))).toFixed(2),
			unfinished: failed.length === 0 ? wrong[0]?.unfinished : undefined,
			at: (shared.find((one) => lead !== undefined && one.output.includes(lead)) ?? wrong[0] ?? first).output,
		},
		...outcomes.filter(({ run }) => run.name !== JEST),
	];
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
	const outcomes = execute(
		picked.map((file) =>
			jestRun(sourceOf(file), {
				engineSpecs: true,
				testPathPattern: `[/.]${path.basename(file, ".luau").replaceAll(".", "\\.")}$`,
				...(filter.testNamePattern === undefined ? {} : { testNamePattern: filter.testNamePattern }),
			}),
		),
	);
	for (const { run, output, problems, unemulated, seconds } of outcomes) {
		const counts = jestCounts(output);
		if (problems.length === 0 && counts !== undefined && counts.passed > 0) {
			passing.push(run.name);
			console.log(`✓ ${run.name}: ${counts.detail} in r-engine (${seconds}s)`);
			continue;
		}
		const cause = causeIn(output);
		const why =
			unemulated.length > 0
				? `reaches what r-engine doesn't emulate: ${unemulated.join(", ")}`
				: cause !== undefined
					? withSources(plain(cause.message).split("\n")[0] ?? "")
					: problems.join("; ") || "Jest found no test in it";
		console.log(`· ${run.name}: still needs Roblox (${why})`);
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
	const [outcome] = execute([e2eRun(test, ["--run-context", "server", ...profiling(test, "server")])]);
	const summary = (side: Side) => shown(path.join(profileOf(test, side), "summary.txt"));
	console.log(`  Where the client's script time went: ${summary("client")}`);
	console.log(`  Where the server's went, run again without the client: ${summary("server")}`);
	if (outcome === undefined || outcome.neverDone || outcome.summary.errors > 0 || outcome.summary.status === "error") {
		console.log(
			"  The test's server waits for its client, so that profile covers a part of it. To measure the server, write a test whose server does the work by itself.",
		);
	}
}

if (engineSpecs) process.exit(tryEngineSpecs());

if (runs.length === 0 && profile && !model.multiPlace) {
	console.log(
		"✗ --profile profiles an end-to-end test, and none matches: write one that does what you want to measure, in tests/e2e/.",
	);
	process.exit(1);
}
if (runs.length === 0 && skipped.size > 0) process.exit(0);
if (runs.length === 0 && !model.multiPlace && !filtered) {
	console.log("No specs or end-to-end tests yet: add a <name>.spec beside the code, or tests/e2e/<feature>.luau.");
	process.exit(0);
}
// A few tests picked by a filter are done in a moment.
if (!filtered) await takeMachineTurn();
let failed = 0;
let late = 0;
let ran = 0;
// A profile times its test, so nothing runs beside it.
const outcomes = execute(runs, profile ? 1 : undefined);
const whole = outcomes.filter(({ problems }) => problems.length === 0).flatMap((one) => [...one.work]);
kept?.keep(new Map(whole.map(([instance, cost]) => [keyOf(instance), cost])));
pass(
	outcomes.flatMap(({ run, output, summary, problems }) => {
		// Jest's own failure is one error; after another, a spec that passed may not have done all it should.
		const sound = problems.length === 0 || ((jestCounts(output)?.failed ?? 0) > 0 && summary.errors === 1);
		return run.name === JEST && sound ? passedSpecs(output) : [];
	}),
);
for (const { run, output, summary, problems, neverDone, stuck, seconds, unfinished, at } of together(outcomes)) {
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

	if (unfinished !== undefined) {
		late++;
		const during = lastSpec(at);
		const where = during === undefined ? "" : ` It was at ${sourceOf(scripts.get(during.spec) ?? during.spec)}.`;
		console.log(`… ${unfinished}${where}`);
		continue;
	}
	failed++;
	const named = (text: string) => withSources(text.trimEnd()).replace(MOUNTED, "");
	const told = (text: string) => named(ownLines(plain(text)));
	const frames = (text = "") => named(ownFrames(plain(text)).trimStart());
	const lead = causeIn(output) ?? waitIn(output);
	const side = (line: EngineLine) => (line.side ? `[${line.side}] ` : "");
	const ranIn = ({ spec, test }: { spec: string; test: string }) =>
		`${sourceOf(scripts.get(spec) ?? spec)}, ${test === "" ? "as it loaded" : `in the test "${test}"`}; the tests after it didn't run.`;
	console.log(`✗ ${run.name}: ${told(headline(output, problems))}`);
	if (lead !== undefined) {
		const [, ...more] = lead.message.split("\n");
		for (const text of [frames(more.join("\n")), frames(lead.trace)])
			if (text !== "") console.log(`  ${side(lead)}${text.replaceAll("\n", "\n    ")}`);
		if (LOOPED.test(lead.message)) {
			console.log(`  ${LOOP_ADVICE}`);
			const last = lastSpec(at);
			if (last !== undefined && NOT_OURS.test(lead.message)) console.log(`  It ran in ${ranIn(last)}`);
		}
	}
	const followed = new Set([lead?.message]);
	for (const line of withoutPassed(output)) {
		if (line === lead || line.message === "@done" || line.message.startsWith("@jest ") || line.message === JEST_FAILED)
			continue;
		if (PROFILESTORE_NOISE.test(line.message)) continue;
		if (followsFrom(lead, line)) {
			// A script that loops on after it was stopped raises the same error again and again.
			if (!followed.has(line.message)) console.log(`  ${side(line)}then ${told(line.message.split("\n")[0] ?? "")}`);
			followed.add(line.message);
			continue;
		}
		const kind = line.kind === "print" ? "" : `${line.kind}: `;
		console.log(`  ${side(line)}${kind}${told(line.message).replaceAll("\n", "\n  ")}`);
		const trace = frames(line.trace);
		if (trace !== "") console.log(`    ${trace.replaceAll("\n", "\n    ")}`);
	}
	const missing = [...new Set(output.flatMap(({ message }) => missingModule(message, model) ?? []))];
	if (missing.length > 0)
		console.log(
			`  It waits for modules that never come, compiled from: ${missing.join(", ")}\n  ${staleOutput(model)}`,
		);
	if (run.test === undefined && neverDone) {
		if (stuck !== undefined) console.log(`  Their time ran out in ${ranIn(stuck)}`);
		console.log(
			(stuck?.test ?? "") === ""
				? "  Jest has no limit for a spec that waits as it loads: what it waits for there never comes."
				: "  The tests that share an engine wait too long together: pass the time in (`now`), or call what the timer calls, rather than waiting for it. Running them again won't help, as simulated time is the same on every machine.",
		);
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
	const slashed = (file: string) => file.replaceAll("\\", "/");
	const files = profile ? [] : specFiles.map((file) => slashed(sourceOf(file)));
	const e2e = fs.existsSync("tests/e2e") ? fs.readdirSync("tests/e2e").filter((file) => file.endsWith(".luau")) : [];
	const { testPathPattern } = filter;
	const matched =
		testPathPattern === undefined ? files : files.filter((file) => new RegExp(testPathPattern).test(file));
	console.log(
		model.multiPlace
			? "No spec or end-to-end test here matches the filter."
			: noMatch(filter, [...files, ...e2e.map((file) => `tests/e2e/${file}`)], matched.length),
	);
	process.exit(model.multiPlace ? 0 : 1);
}
process.exit(failed > 0 ? 1 : late > 0 ? UNFINISHED : 0);

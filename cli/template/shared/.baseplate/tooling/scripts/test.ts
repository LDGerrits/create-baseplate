// A run fails on a non-zero exit, on any script error (r-engine counts errors from scripts other than the
// harness without failing the run), on reaching an engine member r-engine doesn't emulate, and, for an
// end-to-end test, when it never prints "@done".
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { gameModel, gameProjectOf, gameRoot } from "../lib/game.ts";
import { scriptsOf, sourceNamer } from "../lib/trace.ts";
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
const hasSpecs = [...scripts.values()].some(
	(file) => file.endsWith(".spec.luau") && !file.endsWith(".engine.spec.luau"),
);

if (hasSpecs && model.jest === undefined) {
	const where = model.codeProject ?? "the project file";
	console.log(
		model.language === "typescript"
			? `✗ jest: there are specs, but no Jest in the game. Run \`pnpm add -D @rbxts/jest @rbxts/jest-globals\` and mount \`node_modules/@rbxts-js\` under ReplicatedStorage.rbxts_include.node_modules in ${where}: \`"@rbxts-js": { "$path": "node_modules/@rbxts-js" }\`.`
			: `✗ jest: there are specs, but no Jest in the game. Add \`Jest = "jsdotlua/jest@=3.10.0"\` and \`JestGlobals = "jsdotlua/jest-globals@=3.10.0"\` to [dev-dependencies] in wally.toml, run \`wally install\`, and mount DevPackages in ${where}: \`"DevPackages": { "$path": "DevPackages" }\` under ReplicatedStorage.`,
	);
	process.exit(1);
}
const runs: Run[] = [
	...(hasSpecs
		? [
				{
					name: "jest",
					harness: path.join(import.meta.dirname, "test/jest.luau"),
					args: [
						"--run-context",
						"server",
						// Jest loads each module from its Source, which a game script may not read: the harness
						// runs as Studio's command bar does.
						"--identity",
						"4",
						"--seconds",
						"60",
						"--context",
						JSON.stringify({ ...filter, jest: model.jest, roots: model.testRoots }),
					],
				},
			]
		: []),
	...(fs.existsSync("tests/e2e") ? fs.readdirSync("tests/e2e") : [])
		.filter((file) => file.endsWith(".luau") && e2eSelected(`tests/e2e/${file}`, filter))
		.sort()
		.map((file) => ({
			name: `e2e/${path.basename(file, ".luau")}`,
			harness: path.join("tests/e2e", file),
			args: ["--run-context", "loopback", "--mode", "play", "--player", "Tester", "--seconds", String(E2E_SECONDS)],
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

const filtered = filter.testPathPattern !== undefined || filter.testNamePattern !== undefined;
if (runs.length === 0 && !model.multiPlace && !filtered) {
	console.log("No specs or end-to-end tests yet: add a <name>.spec beside the code, or tests/e2e/<feature>.luau.");
	process.exit(0);
}
let failed = 0;
let ran = 0;
for (const run of runs) {
	const started = performance.now();
	const engine = spawnSync(
		"r-engine",
		["run", "--rojo", project, "--load-string", "--harness", run.harness, ...run.args],
		{
			encoding: "utf8",
			maxBuffer: 64 * 1024 * 1024,
		},
	);
	const seconds = ((performance.now() - started) / 1000).toFixed(2);

	let summary: EngineSummary;
	try {
		summary = JSON.parse(engine.stdout);
	} catch {
		failed++;
		console.log(
			engine.error === undefined
				? `✗ ${run.name}: r-engine printed no summary (exit ${engine.status})\n${engine.stderr.trim()}`
				: `✗ ${run.name}: couldn't start r-engine (${engine.error.message}); run the tests through mise: \`mise run test\``,
		);
		continue;
	}

	const output = summary.output ?? [];
	const neverDone =
		run.needsDone === true && summary.status !== "error" && !output.some((line) => line.message === "@done");
	const unemulated = (summary.unemulated ?? []).filter(
		(member) => !SESSION_MEMBERS.some((pattern) => pattern.test(member.member)),
	);
	const problems = [
		engine.status !== 0 && `r-engine exited ${engine.status}`,
		summary.status === "error" && (summary.failure ?? "the harness failed"),
		summary.errors > 0 && `${summary.errors} script error(s)`,
		unemulated.length > 0 &&
			`reached what r-engine doesn't emulate (${unemulated.map((u) => (u.first === null ? u.member : `${u.member} at ${u.first}`)).join(", ")}); test that in a *.engine.spec`,
		neverDone && `the test never printed "@done" in its ${E2E_SECONDS} simulated seconds`,
	].filter(Boolean);

	const jestLine = output.find((line) => line.message.startsWith("@jest "));
	const detail = jestLine ? jestLine.message.slice("@jest ".length) : "passed";
	// Tests a name filter leaves out count as skipped in the total, so count what ran.
	const counts = jestLine ? /(\d+) passed, (\d+) failed/.exec(jestLine.message) : null;
	ran += counts ? Number(counts[1]) + Number(counts[2]) : 1;
	if (problems.length === 0) {
		// A filter that picked an end-to-end test leaves Jest nothing to run.
		const nothing = filtered && counts !== null && Number(counts[1]) + Number(counts[2]) === 0;
		if (!nothing) console.log(`✓ ${run.name}: ${detail} (${seconds}s)`);
		continue;
	}

	failed++;
	// When one side fails an assert, the other usually times out waiting for it: say the cause.
	const cause = output.find((line) => line.kind === "error" && !/timed out|Jest: tests failed/i.test(line.message));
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
			`  An end-to-end test gets ${E2E_SECONDS} simulated seconds, which pass in a moment, so a wait longer than that never ends: shorten the interval for the test, or pass the time in (\`now\`) and test the long timer in a spec, rather than waiting for it.\n  If it waits on a touch or physics instead: the tests run r-engine without physics. Test that in an *.engine.spec, run in Roblox by \`mise run test:engine\`.`,
		);
	}
}

if (failed === 0 && ran === 0 && filtered && !model.multiPlace) {
	console.log("✗ No spec or end-to-end test matches the filter; `mise run test` runs them all.");
	process.exit(1);
}
process.exit(failed > 0 ? 1 : 0);

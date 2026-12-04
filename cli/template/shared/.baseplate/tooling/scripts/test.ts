// A run fails on a non-zero exit, on any script error (ree counts errors from scripts other than the
// harness without failing the run), on reaching an engine member ree doesn't emulate, and, for an
// end-to-end test, when it never prints "@done".
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { SourceMap } from "node:module";
import path from "node:path";
import { gameModel, gameProjectOf, gameRoot, pathsIn } from "../lib/game.ts";
import { e2eSelected, parseTestArgs, type TestArgs } from "./test-filter.ts";

// An end-to-end test runs on simulated time, so a long wait costs milliseconds: the limit only ends a
// test that never finishes. A timer longer than this is tested in a spec, with the time passed in.
const E2E_SECONDS = 300;

// ree reports these in every session a player joins (the avatar's own body, built from its assets) or
// whose place streams, whatever the game's code does, so they fail no run.
const SESSION_MEMBERS = [/^Player\.LoadCharacter \(the avatar's appearance\b/, /^Workspace\.StreamingEnabled\b/];

interface Run {
	name: string;
	harness: string;
	args: string[];
	needsDone?: boolean;
}

interface ReeLine {
	message: string;
	kind: string;
	side?: string;
	trace?: string;
}

interface ReeSummary {
	status: string;
	failure?: string;
	errors: number;
	output?: ReeLine[];
	unemulated?: { member: string; first: string | null }[];
}

const PACKAGES = /(^|\/)(Packages|ServerPackages|DevPackages|node_modules)(\/|$)/;

let filter: TestArgs;
try {
	filter = parseTestArgs(process.argv.slice(2));
} catch (error) {
	console.error(`✗ ${(error as Error).message}`);
	process.exit(2);
}
// Where Jest is and where its specs are come from the project file, so a game that mounts them
// elsewhere than the starter does runs the same.
const model = gameModel();
const project =
	filter.project ?? gameProjectOf(gameRoot(), path.relative(gameRoot(), process.cwd()).replaceAll("\\", "/") || ".");
const projectFile = JSON.parse(fs.readFileSync(project, "utf8")) as { tree?: unknown; globIgnorePaths?: string[] };
const ignored = (file: string) => (projectFile.globIgnorePaths ?? []).some((glob) => path.matchesGlob(file, glob));

// Each Luau script the project mounts, by its instance path, which is how a trace names it. Rogen
// mounts some folders file by file (one split to leave out the shared specs in a multi-place game).
const scripts = new Map<string, string>();
for (const { instance, path: mount } of pathsIn(projectFile.tree)) {
	if (PACKAGES.test(mount) || !fs.existsSync(mount)) continue;
	if (!fs.statSync(mount).isDirectory()) {
		if (mount.endsWith(".luau") && !ignored(mount)) scripts.set(instance.join("."), mount);
		continue;
	}
	for (const file of fs.readdirSync(mount, { recursive: true, encoding: "utf8" })) {
		const parts = file.split(path.sep);
		const at = path.posix.join(mount, ...parts);
		if (!file.endsWith(".luau") || ignored(at)) continue;
		const name = (parts.pop() ?? "").replace(/(\.server|\.client)?\.luau$/, "");
		scripts.set([...instance, ...parts, ...(name === "init" ? [] : [name])].join("."), at);
	}
}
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
// ree loads each end-to-end test as ReplicatedStorage.RURFixtures.<name>.
for (const run of runs) {
	if (run.name.startsWith("e2e/")) scripts.set(`ReplicatedStorage.RURFixtures.${run.name.slice(4)}`, run.harness);
}

const shown = (file: string) => path.relative(process.env.ROOT ?? process.cwd(), path.resolve(file));
const maps = new Map<string, SourceMap | undefined>();
// A script compiled from TypeScript has a source map beside it, which leads to the line it came from.
function origin(file: string, line: number): string | undefined {
	if (!maps.has(file)) {
		try {
			maps.set(file, new SourceMap(JSON.parse(fs.readFileSync(`${file}.map`, "utf8"))));
		} catch {
			maps.set(file, undefined);
		}
	}
	const map = maps.get(file);
	if (map === undefined) return `${shown(file)}:${line}`;
	// The line's first mapped segment, or its last when none starts the line.
	for (const column of [0, Number.MAX_SAFE_INTEGER]) {
		const entry = map.findEntry(line - 1, column) as {
			generatedLine?: number;
			originalSource?: string;
			originalLine?: number;
		};
		if (entry.generatedLine === line - 1 && entry.originalSource !== undefined)
			return `${shown(path.resolve(path.dirname(file), entry.originalSource))}:${(entry.originalLine ?? 0) + 1}`;
	}
	return undefined;
}

const withSources = (text: string) =>
	text.replace(/[\w@-]+(?:\.[\w@-]+)+:(\d+)/g, (frame, line: string) => {
		const file = scripts.get(frame.slice(0, frame.lastIndexOf(":")));
		const source = file === undefined ? undefined : origin(file, Number(line));
		return source === undefined ? frame : `${frame} → ${source}`;
	});

const plain = (text: string) => text.replace(/\x1b\[[0-9;]*m/g, "");

const NOT_OURS = /rbxts_include|node_modules|_Index|DevPackages|\brur\.\w+:|RURFixtures\.jest\b/;
const FRAME = /^\s*\S+:\d+(\s|$)/;
const ownLines = (text: string) =>
	text
		.split("\n")
		.filter((line, index) => index === 0 || !(FRAME.test(line) && NOT_OURS.test(line)))
		.join("\n");

// A multi-place game runs each place's tests apart, and one place may have none, or none the filter matches.
const filtered = filter.testPathPattern !== undefined || filter.testNamePattern !== undefined;
if (runs.length === 0 && !model.multiPlace && !filtered) {
	console.log("No specs or end-to-end tests yet: add a <name>.spec beside the code, or tests/e2e/<feature>.luau.");
	process.exit(0);
}
let failed = 0;
let ran = 0;
for (const run of runs) {
	const started = performance.now();
	const ree = spawnSync("ree", ["run", "--rojo", project, "--load-string", "--harness", run.harness, ...run.args], {
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
	});
	const seconds = ((performance.now() - started) / 1000).toFixed(2);

	let summary: ReeSummary;
	try {
		summary = JSON.parse(ree.stdout);
	} catch {
		failed++;
		console.log(
			ree.error === undefined
				? `✗ ${run.name}: ree printed no summary (exit ${ree.status})\n${ree.stderr.trim()}`
				: `✗ ${run.name}: couldn't start ree (${ree.error.message}); run the tests through mise: \`mise run test\``,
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
		ree.status !== 0 && `ree exited ${ree.status}`,
		summary.status === "error" && (summary.failure ?? "the harness failed"),
		summary.errors > 0 && `${summary.errors} script error(s)`,
		unemulated.length > 0 &&
			`reached what ree doesn't emulate (${unemulated.map((u) => (u.first === null ? u.member : `${u.member} at ${u.first}`)).join(", ")}); test that in a *.engine.spec`,
		neverDone && `the test never printed "@done" in its ${E2E_SECONDS} simulated seconds`,
	].filter(Boolean);

	const jestLine = output.find((line) => line.message.startsWith("@jest "));
	const detail = jestLine ? jestLine.message.slice("@jest ".length) : "passed";
	// Tests a name filter leaves out count as skipped in the total, so count what ran.
	const counts = jestLine ? /(\d+) passed, (\d+) failed/.exec(jestLine.message) : null;
	ran += counts ? Number(counts[1]) + Number(counts[2]) : 1;
	if (problems.length === 0) {
		console.log(`✓ ${run.name}: ${detail} (${seconds}s)`);
		continue;
	}

	failed++;
	console.log(`✗ ${run.name}: ${problems.join("; ")}`);
	for (const line of output) {
		if (line.message === "@done" || line.message.startsWith("@jest ") || line.message === "Jest: tests failed")
			continue;
		const side = line.side ? `[${line.side}] ` : "";
		const kind = line.kind === "print" ? "" : `${line.kind}: `;
		console.log(`  ${side}${kind}${withSources(ownLines(plain(line.message))).replaceAll("\n", "\n  ")}`);
		if (line.trace) console.log(`    ${withSources(ownLines(plain(line.trace)).trim()).replaceAll("\n", "\n    ")}`);
	}
	const timedOut =
		output.some((line) => line.kind !== "print" && /timed out/i.test(line.message)) ||
		(summary.errors === 0 && neverDone);
	if (run.name.startsWith("e2e/") && timedOut) {
		console.log(
			`  An end-to-end test gets ${E2E_SECONDS} simulated seconds, which pass in a moment, so a wait longer than that never ends: shorten the interval for the test, or pass the time in (\`now\`) and test the long timer in a spec, rather than waiting for it.\n  If it waits on a touch or physics instead: ree doesn't emulate them. Test that in an *.engine.spec, run in Roblox by \`mise run test:engine\`.`,
		);
	}
}

if (failed === 0 && ran === 0 && filtered && !model.multiPlace) {
	console.log("✗ No spec or end-to-end test matches the filter; `mise run test` runs them all.");
	process.exit(1);
}
process.exit(failed > 0 ? 1 : 0);

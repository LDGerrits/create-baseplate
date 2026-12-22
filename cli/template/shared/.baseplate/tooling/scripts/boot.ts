// The check's boot step: starts the game offline in r-engine, its server and a player's client with the
// game's own scripts, runs it for a few seconds of game time, and fails on any script error, or on a module
// that never comes. Types and tests pass on a game that stops as soon as it starts; this doesn't.
import path from "node:path";
import { LOOP_ADVICE, LOOPED, runEngine, stoppedEarly } from "../lib/engine.ts";
import { gameModel, gameProjectOf, gameRoot } from "../lib/game.ts";
import { missingModule } from "../lib/stale-output.ts";
import { foldPackageFrames, gameTrace, scriptsOf, sourceNamer } from "../lib/trace.ts";
import { outOfTime, UNFINISHED } from "../lib/unfinished.ts";
import { beforeLimit } from "./test-report.ts";

// A script that waits for a module says so after five.
const SECONDS = 6;
// It takes about a second, and r-engine stops a script that ran for a minute without yielding.
const REAL_SECONDS = Number(process.env.BASEPLATE_BOOT_SECONDS) || 120;

interface Line {
	kind: string;
	message: string;
	side?: string;
	trace?: string;
}

const project = gameProjectOf(gameRoot(), path.relative(gameRoot(), process.cwd()).replaceAll("\\", "/") || ".");
const engine = runEngine(
	"r-engine",
	[
		"run",
		...["--rojo", project, "--run-context", "loopback", "--mode", "play", "--player", "Tester"],
		...["--physics", "on", "--seconds", `${SECONDS}`],
		...["--max-script-timeouts", "1", "--max-wall-seconds", `${REAL_SECONDS}`],
	],
	REAL_SECONDS + 30,
);
const stopped = stoppedEarly(engine, "the game's start", REAL_SECONDS + 30);
if (stopped !== undefined) {
	console.log(`✗ ${stopped.why}`);
	process.exit(stopped.code);
}
const capped = engine.status === UNFINISHED;
const didNotFinish = () => {
	console.log(outOfTime("the game's start", REAL_SECONDS));
	process.exit(UNFINISHED);
};

let output: Line[];
try {
	output = (JSON.parse(engine.stdout) as { output?: Line[] }).output ?? [];
} catch {
	if (capped) didNotFinish();
	console.log(`✗ the game didn't start: ${engine.error?.message ?? engine.stderr.trim()}`);
	process.exit(1);
}
if (capped) output = beforeLimit(output);
const model = gameModel();
const missing = [...new Set(output.flatMap(({ message }) => missingModule(message, model) ?? []))];
if (missing.length > 0)
	console.log(`✗ the game waits for modules that never come, compiled from: ${missing.join(", ")}`);
// After a script that ran on, r-engine adds that it stopped the run.
const errors = output.filter((line) => line.kind === "error" && !/script timeouts: the run stops/.test(line.message));
if (errors.length === 0) {
	if (missing.length > 0) process.exit(1);
	if (capped) didNotFinish();
	console.log(`✓ the game starts and runs ${SECONDS} s without an error`);
	process.exit(0);
}
const withSources = sourceNamer(scriptsOf(project));
console.log(
	`✗ the game has ${errors.length === 1 ? "an error" : `${errors.length} errors`} in its first ${SECONDS} s:`,
);
for (const { side, message, trace } of errors) {
	console.log(`  [${side}] ${foldPackageFrames(withSources(message)).replaceAll("\n", "\n  ")}`);
	const frames = gameTrace(trace, withSources);
	if (frames !== undefined) console.log(`    ${frames.replaceAll("\n", "\n    ")}`);
	if (LOOPED.test(message)) console.log(`    ${LOOP_ADVICE}`);
}
const place = path.relative(gameRoot(), process.cwd()) === "" ? "" : ` ${path.basename(process.cwd())}`;
console.log(`Watch it happen: mise run play${place}`);
process.exit(1);

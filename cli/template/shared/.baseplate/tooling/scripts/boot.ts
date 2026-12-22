// The check's boot step: starts the game offline in r-engine, its server and a player's client with the
// game's own scripts, runs it for a few seconds of game time, and fails on any script error. Types
// and tests pass on a game that stops as soon as it starts; this doesn't.
import path from "node:path";
import { runEngine, stoppedEarly } from "../lib/engine.ts";
import { gameProjectOf, gameRoot } from "../lib/game.ts";
import { foldPackageFrames, gameTrace, scriptsOf, sourceNamer } from "../lib/trace.ts";

const SECONDS = 5;
// It takes about a second; r-engine stops a script that runs a minute without yielding, but not one that
// catches that error and loops again.
const REAL_SECONDS = 30;

interface Line {
	kind: string;
	message: string;
	side?: string;
	trace?: string;
}

const project = gameProjectOf(gameRoot(), path.relative(gameRoot(), process.cwd()).replaceAll("\\", "/") || ".");
const start = (...options: string[]) =>
	runEngine(
		"r-engine",
		[
			"run",
			"--rojo",
			project,
			"--run-context",
			"loopback",
			"--mode",
			"play",
			"--player",
			"Tester",
			"--physics",
			"on",
			"--seconds",
			`${SECONDS}`,
			...options,
		],
		REAL_SECONDS,
	);
const outputOf = (stdout: string) => (JSON.parse(stdout) as { output?: Line[] }).output ?? [];

/** Where the script that doesn't yield is: r-engine tells when it is the one to stop it. */
function looping(): string | undefined {
	try {
		const lines = outputOf(start("--script-timeout", "0.5", "--max-script-timeouts", "1").stdout);
		const stopped = lines.find((line) => line.message.includes("Script timeout"));
		return gameTrace(stopped?.trace, sourceNamer(scriptsOf(project)));
	} catch {
		return undefined;
	}
}

const engine = start();
const stopped = stoppedEarly(engine, "the game", REAL_SECONDS);
if (stopped !== undefined) {
	const where = looping();
	console.log(
		where === undefined
			? `✗ ${stopped}`
			: `✗ the game was still running after ${REAL_SECONDS} s of real time. A script ran on without yielding here: a loop needs a \`task.wait()\` in it, or an end it reaches.\n  ${where.replaceAll("\n", "\n  ")}`,
	);
	process.exit(1);
}

let output: Line[];
try {
	output = outputOf(engine.stdout);
} catch {
	console.log(`✗ the game didn't start: ${engine.error?.message ?? engine.stderr.trim()}`);
	process.exit(1);
}
const errors = output.filter((line) => line.kind === "error");
if (errors.length === 0) {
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
}
const place = path.relative(gameRoot(), process.cwd()) === "" ? "" : ` ${path.basename(process.cwd())}`;
console.log(`Watch it happen: mise run play${place}`);
process.exit(1);

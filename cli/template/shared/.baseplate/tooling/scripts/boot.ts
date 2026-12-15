// The check's boot step: starts the game offline in r-engine, its server and a player's client with the
// game's own scripts, runs it for a few seconds of game time, and fails on any script error. Types
// and tests pass on a game that stops as soon as it starts; this doesn't.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { gameProjectOf, gameRoot } from "../lib/game.ts";
import { scriptsOf, sourceNamer } from "../lib/trace.ts";

const SECONDS = 5;

const project = gameProjectOf(gameRoot(), path.relative(gameRoot(), process.cwd()).replaceAll("\\", "/") || ".");
const engine = spawnSync(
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
	],
	{ encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
);

let output: { kind: string; message: string; side?: string }[];
try {
	output = (JSON.parse(engine.stdout) as { output?: typeof output }).output ?? [];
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
for (const { side, message } of errors) console.log(`  [${side}] ${withSources(message).replaceAll("\n", "\n  ")}`);
const place = path.relative(gameRoot(), process.cwd()) === "" ? "" : ` ${path.basename(process.cwd())}`;
console.log(`Watch it happen: mise run play${place}`);
process.exit(1);

// r-engine and r-interface run the game's own scripts, and one that loops without yielding stops the
// engine's clock, so a limit on game time never comes: each run also gets one on real time.
import { type SpawnSyncReturns, spawnSync } from "node:child_process";

export const ENGINE_SECONDS = 120;

/** Runs an engine command to its end, or until `seconds` of real time pass. */
export function runEngine(command: string, args: string[], seconds = ENGINE_SECONDS): SpawnSyncReturns<string> {
	return spawnSync(command, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: seconds * 1000 });
}

/** Why a run ended before it finished, if something stopped it. */
export function stoppedEarly(
	run: SpawnSyncReturns<string>,
	what: string,
	seconds = ENGINE_SECONDS,
): string | undefined {
	if ((run.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT")
		return `${what} was still running after ${seconds} s of real time, so it was stopped. Most often a script loops without yielding (a \`while\` loop with no \`task.wait()\` in it); otherwise the run is slower than this machine allows`;
	if (run.signal !== null) return `${what} was stopped by ${run.signal} before it finished`;
	return undefined;
}

/** What r-engine and r-interface print in every run, which says nothing about the game. */
export const ENGINE_NOISE = [
	/^Workspace\.StreamingEnabled\b/,
	/Roblox API services available/,
	// Said of every game's StarterPlayerScripts mapping, a folder, which Rojo builds fine.
	/StarterPlayerScripts has "\$className": "StarterPlayerScripts" and a \$path/,
];

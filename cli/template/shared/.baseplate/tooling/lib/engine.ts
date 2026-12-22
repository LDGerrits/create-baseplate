// r-engine and r-interface run the game's own scripts, and one that loops without yielding stops the
// engine's clock, so a limit on game time never comes: each run also gets one on real time.
import { type SpawnSyncReturns, spawnSync } from "node:child_process";

export const ENGINE_SECONDS = 120;

/** Runs an engine command to its end, or until `seconds` of real time pass. */
export function runEngine(
	command: string,
	args: string[],
	seconds = ENGINE_SECONDS,
	input?: string,
): SpawnSyncReturns<string> {
	return spawnSync(command, args, { encoding: "utf8", input, maxBuffer: 512 * 1024 * 1024, timeout: seconds * 1000 });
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

/** What ProfileStore prints in every offline run, where nothing is saved. */
export const PROFILESTORE_NOISE = /Roblox API services available/;

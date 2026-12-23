// r-engine and r-interface run the game's own scripts, and one that loops without yielding stops the
// engine's clock, so a limit on game time never comes. r-engine stops such a script itself, by the time it
// had the processor, and says so. Every run also gets a limit on real time, which says how busy the machine was.
import { type SpawnSyncReturns, spawnSync } from "node:child_process";
import { howBusy, outOfTime, UNFINISHED } from "./unfinished.ts";

export const ENGINE_SECONDS = 120;
/** How r-engine ends when it stopped a script that ran on: `Script timeout: exhausted allowed execution time`. */
export const LOOPED = /Script timeout: exhausted/;
export const LOOP_ADVICE =
	"A script ran on without yielding: a loop needs a `task.wait()` in it, or an end it reaches.";

/** Runs an engine command to its end, or until `seconds` of real time pass. */
export function runEngine(
	command: string,
	args: string[],
	seconds = ENGINE_SECONDS,
	input?: string,
): SpawnSyncReturns<string> {
	return spawnSync(command, args, { encoding: "utf8", input, maxBuffer: 512 * 1024 * 1024, timeout: seconds * 1000 });
}

export interface Stopped {
	why: string;
	code: number;
}

/** Why a run ended before it finished, if something stopped it. */
export function stoppedEarly(
	run: SpawnSyncReturns<string>,
	what: string,
	seconds = ENGINE_SECONDS,
): Stopped | undefined {
	if ((run.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT")
		return { why: outOfTime(what, seconds), code: UNFINISHED };
	if (run.signal !== null) return { why: `${what} was stopped by ${run.signal} before it finished`, code: 1 };
	return undefined;
}

/**
 * What it means that r-interface, which doesn't stop a script that loops, was silent for `seconds` where it needs
 * one or two: on a machine with cores to spare, that a script loops.
 */
export function silent(what: string, seconds: number, load = howBusy()): Stopped {
	const loops = "a script probably loops without yielding (a `while` loop with no `task.wait()` in it)";
	if (load === "busy") return { why: outOfTime(what, seconds, load), code: UNFINISHED };
	if (load === "unknown")
		return {
			why: `${what} was still running after ${seconds} s. Run it again: when it ends here each time, ${loops}. Otherwise the machine was busy, which says nothing about the code.`,
			code: UNFINISHED,
		};
	return {
		why: `${what} was still running after ${seconds} s, on a machine that had time for it: ${loops}`,
		code: 1,
	};
}

/** What ProfileStore prints in every offline run, where nothing is saved. */
export const PROFILESTORE_NOISE = /Roblox API services available/;

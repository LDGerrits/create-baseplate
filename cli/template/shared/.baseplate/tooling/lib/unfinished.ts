// A run that reached a time limit says how busy the machine was, not that the code is wrong, so it ends
// with a code and words of its own.
import os from "node:os";

/** The exit code of what ran out of time, as `timeout` and r-engine give it. */
export const UNFINISHED = 124;

/**
 * Whether more ran on this machine in the last minute than it has cores for, so that anything may be slow.
 * Windows doesn't say.
 */
export function howBusy(): "busy" | "calm" | "unknown" {
	const last = os.loadavg()[0] ?? 0;
	if (last === 0) return "unknown";
	return last > os.availableParallelism() ? "busy" : "calm";
}

const measured = () => {
	const last = os.loadavg()[0] ?? 0;
	return last === 0 ? "" : ` (load ${last.toFixed(0)} on ${os.availableParallelism()} cores)`;
};

/** What to tell of `what`, which was stopped after `seconds`. */
export const outOfTime = (what: string, seconds: number, load = howBusy()) =>
	`${what} didn't finish in ${seconds} s${measured()}. That says nothing about the code: change nothing for it, and run it again${load === "busy" ? " when the machine is less busy" : ". When it ends here each time, it needs more than that limit allows: tell the user"}.`;

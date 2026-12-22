// What a failed test run leads with. When one side of an end-to-end test fails, the other usually gives
// up waiting for it, so the cause is the first error that isn't a wait; when every error is one, the
// one that waited least, which gave up first. r-engine times every error of the harness at the end of
// the run, so the order they happened in is lost.
import { stripVTControlCharacters as plain } from "node:util";
import { LOOPED } from "../lib/engine.ts";

export interface EngineLine {
	message: string;
	kind: string;
	side?: string;
	trace?: string;
}

export const JEST_FAILED = "Jest: tests failed";
const CAPPED = /reached (its )?wall-clock cap/i;
const WAITED = /timed out|gave up after|reached (its )?wall-clock cap/i;
/** r-engine's own line after a script that ran on, which the error before it says better. */
const STOPPED = /script timeouts: the run stops/;

const errorsIn = (output: EngineLine[]) =>
	output.filter((line) => line.kind === "error" && line.message !== JEST_FAILED);

/** The first error that isn't a wait giving up. */
export const causeIn = (output: EngineLine[]) => errorsIn(output).find((line) => !WAITED.test(line.message));

/** The wait that gave up first, as far as can be told: the shortest, and of two as long the server's. */
export function waitIn(output: EngineLine[]): EngineLine | undefined {
	const seconds = ({ message }: EngineLine) => Number(/after (\d+(?:\.\d+)?) s/.exec(message)?.[1] ?? Infinity);
	const late = ({ side }: EngineLine) => (side === "server" ? 0 : 1);
	return errorsIn(output)
		.filter((line) => WAITED.test(line.message))
		.sort((a, b) => (seconds(a) === seconds(b) ? late(a) - late(b) : seconds(a) - seconds(b)))[0];
}

/**
 * What a run printed before r-engine reached the limit on real time. The script it stopped there gets the error of
 * one that ran on too, whatever it was doing, and what comes after follows from that.
 */
export function beforeLimit<T extends EngineLine>(output: T[]): T[] {
	const cut = output.findIndex((line) => LOOPED.test(line.message));
	return (cut === -1 ? output : output.slice(0, cut)).filter((line) => !CAPPED.test(line.message));
}

/** Whether something failed before r-engine reached the limit on real time. */
export function failedBefore(output: EngineLine[]): boolean {
	const before = beforeLimit(output);
	return causeIn(before) !== undefined || before.some((line) => /^\s*(FAIL\s|✕ )/m.test(plain(line.message)));
}

const firstLine = (line: EngineLine) => line.message.split("\n")[0] ?? "";

/** The errors that only follow from `lead`: waits it kept from ending, and scripts the same loop stopped. */
export const followsFrom = (lead: EngineLine | undefined, line: EngineLine): boolean =>
	lead !== undefined &&
	line !== lead &&
	line.kind === "error" &&
	(WAITED.test(line.message) || (LOOPED.test(lead.message) && LOOPED.test(line.message)));

export interface JestCounts {
	detail: string;
	passed: number;
	failed: number;
}

export function jestCounts(output: EngineLine[]): JestCounts | undefined {
	const line = output.find((entry) => entry.message.startsWith("@jest "));
	const counts = line ? /(\d+) passed, (\d+) failed/.exec(line.message) : null;
	return line && counts
		? { detail: line.message.slice("@jest ".length), passed: Number(counts[1]), failed: Number(counts[2]) }
		: undefined;
}

/** The spec that ran last, by its path in the game, and the test in it: "" while the spec was still loading. */
export function lastSpec(output: EngineLine[]): { spec: string; test: string } | undefined {
	const said = output.findLast((line) => line.message.startsWith("@spec "))?.message.slice("@spec ".length);
	const [spec = "", test = ""] = said?.split("\t") ?? [];
	return said === undefined ? undefined : { spec, test };
}

/**
 * The lines without what Jest prints of the tests that passed, which would bury the ones that failed, and
 * without its summary, which says those again. Jest indents its lines; what the code prints stays.
 */
export function withoutPassed(output: EngineLine[]): EngineLine[] {
	let block: "passed" | "summary" | undefined;
	return output.filter((line) => {
		const message = plain(line.message);
		if (/^Summary of all failing tests/.test(message)) block = "summary";
		else if (/^Test Suites:/.test(message)) block = undefined;
		else if (block !== "summary" && /^\s*(PASS|FAIL)\s/.test(message))
			block = /^\s*PASS\s/.test(message) ? "passed" : undefined;
		if (/^\s*✓ |^@spec /.test(message) || STOPPED.test(message)) return false;
		return block === undefined || (block === "passed" && /^\S/.test(message));
	});
}

/** The one line a failed run leads with, its first line only; `problems` say what failed when no line does. */
export function headline(output: EngineLine[], problems: string[]): string {
	const lead = causeIn(output) ?? waitIn(output);
	if (lead !== undefined) return firstLine(lead);
	const counts = jestCounts(output);
	if (counts !== undefined && counts.failed > 0) return counts.detail;
	return problems.join("; ");
}

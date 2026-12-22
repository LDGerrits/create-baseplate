// What a failed test run leads with. When one side of an end-to-end test fails, the other usually gives
// up waiting for it, so the cause is the first error that isn't a wait; when every error is one, the
// server's, as the client's test waits on the server's checks. r-engine times every error of the
// harness at the end of the run, so the order they happened in is lost.

export interface EngineLine {
	message: string;
	kind: string;
	side?: string;
	trace?: string;
}

export const JEST_FAILED = "Jest: tests failed";
const WAITED = /timed out|gave up after/i;

const errorsIn = (output: EngineLine[]) =>
	output.filter((line) => line.kind === "error" && line.message !== JEST_FAILED);

/** The first error that isn't a wait giving up. */
export const causeIn = (output: EngineLine[]) => errorsIn(output).find((line) => !WAITED.test(line.message));

/** The wait that gave up first, as far as can be told: the server's. */
export function waitIn(output: EngineLine[]): EngineLine | undefined {
	const waits = errorsIn(output).filter((line) => WAITED.test(line.message));
	return waits.find((line) => line.side === "server") ?? waits[0];
}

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

/** Jest's report without the suites that passed and its totals, which can push what failed past what the check shows. */
export function failuresIn(output: EngineLine[]): EngineLine[] {
	let failed = true;
	return output.filter(({ kind, message }) => {
		const heading = /^\s*(PASS|FAIL|Test Suites:)\s/.exec(message)?.[1];
		if (heading !== undefined) failed = heading === "FAIL";
		return failed || kind !== "print";
	});
}

/** The one line a failed run leads with, its first line only; `problems` say what failed when no line does. */
export function headline(output: EngineLine[], problems: string[]): string {
	const lead = causeIn(output) ?? waitIn(output);
	if (lead !== undefined) return lead.message.split("\n")[0] ?? "";
	const counts = jestCounts(output);
	if (counts !== undefined && counts.failed > 0) return counts.detail;
	return problems.join("; ");
}

import assert from "node:assert/strict";
import { test } from "node:test";
import {
	asOneRun,
	type EngineLine,
	failedBefore,
	followsFrom,
	headline,
	JEST_FAILED,
	lastSpec,
	passedSpecs,
	withoutPassed,
	withoutWork,
} from "./test-report.ts";

const error = (side: string, message: string): EngineLine => ({ kind: "error", side, message });

test("an end-to-end test leads with the error that isn't a wait", () => {
	const output = [
		error("client", "coins:23: gave up after 120 s waiting for the server's checks"),
		error("server", "coins:40: expected 101 coins, got 100\nmore"),
	];
	assert.equal(headline(output, []), "coins:40: expected 101 coins, got 100");
});

test("when every error is a wait, the one that waited least leads", () => {
	const output = [
		error("client", "coins:23: gave up after 120 s waiting for its own coin"),
		error("server", "coins:23: gave up after 90 s waiting for the minute's coin"),
	];
	assert.equal(headline(output, ["r-engine exited 1"]), "coins:23: gave up after 90 s waiting for the minute's coin");
	assert.equal(headline([error("client", "timed out waiting for the shop")], []), "timed out waiting for the shop");
});

test("the wait that gave up first leads, and the longer ones follow from it", () => {
	const short = error("client", "shop:9: gave up after 5 s waiting for the purchase");
	const long = error("server", "shop:30: gave up after 120 s waiting for the client's checks");
	assert.equal(headline([long, short], []), short.message);
	assert.equal(followsFrom(short, long), true);
	assert.equal(followsFrom(error("server", "shop:2: attempt to index nil"), short), true);
	assert.equal(followsFrom(short, error("server", "shop:2: attempt to index nil")), false);
});

test("the run's time limit follows from a loop, and leads when nothing else says why", () => {
	const loop = error("server", "shop:4: Script timeout: exhausted allowed execution time");
	const cap = error("client", "after frame 0: reached wall-clock cap (120.0 s)");
	assert.equal(headline([cap, loop], []), loop.message);
	assert.equal(followsFrom(loop, cap), true);
	assert.equal(headline([cap], []), cap.message);
});

test("a loop in a spec is placed in the test that ran last, which its error doesn't name", () => {
	const print = (message: string) => ({ kind: "print", message });
	const output = [
		print("@spec ServerScriptService.a.spec\t"),
		print("@spec ServerScriptService.a.spec\ta adds"),
		print("@spec ServerScriptService.b.spec\t"),
		error("server", "promise:299: Script timeout: exhausted allowed execution time"),
	];
	assert.deepEqual(lastSpec(output), { spec: "ServerScriptService.b.spec", test: "" });
	assert.deepEqual(lastSpec(output.slice(0, 2)), { spec: "ServerScriptService.a.spec", test: "a adds" });
	assert.equal(lastSpec([]), undefined);
	assert.deepEqual(withoutPassed(output), output.slice(3));
});

test("the tests that passed don't bury the one that failed, nor does Jest's summary say it again", () => {
	const lines = [
		"\u001b[7m\u001b[32m PASS \u001b[0m \u001b[2mshared/\u001b[22ma.spec ",
		"  a",
		"    \u001b[32m✓\u001b[39m \u001b[2mworks (0 ms)\u001b[22m",
		"printed by the code",
		" FAIL  shared/b.spec ",
		"  b",
		"    ✓ starts (0 ms)",
		"    ✕ ends (0 ms)",
		"  ● b › ends",
		" PASS  shared/c.spec ",
		"  c",
		"",
		"Summary of all failing tests",
		" FAIL  shared/b.spec ",
		"  ● b › ends",
		"Test Suites: 1 failed, 2 passed, 3 total",
	];
	const kept = withoutPassed(lines.map((message) => ({ kind: "print", message })));
	assert.deepEqual(
		kept.map(({ message }) => message),
		[
			"printed by the code",
			" FAIL  shared/b.spec ",
			"  b",
			"    ✕ ends (0 ms)",
			"  ● b › ends",
			"Test Suites: 1 failed, 2 passed, 3 total",
		],
	);
});

test("failed specs lead with Jest's count", () => {
	const output = [{ kind: "print", message: "@jest 0 passed, 1 failed, 1 total" }, error("server", JEST_FAILED)];
	assert.equal(headline(output, ["r-engine exited 1", JEST_FAILED]), "0 passed, 1 failed, 1 total");
});

test("with no error to show, the problems are the headline", () => {
	assert.equal(headline([], ['the test never printed "@done"']), 'the test never printed "@done"');
});

test("a run that r-engine ended at the limit on real time failed only when a test did before", () => {
	const cut = [
		error("server", "Script timeout: exhausted allowed execution time"),
		error("server", "Requested module experienced an error while loading"),
		error("client", "after frame 60: reached wall-clock cap (340.0 s)"),
	];
	assert.equal(failedBefore(cut), false);
	assert.equal(failedBefore([{ kind: "print", message: " FAIL  shared/b.spec " }, ...cut]), true);
	assert.equal(failedBefore([error("server", "attempt to index nil with 'Name'"), ...cut]), true);
});

test("the specs of several engines read as one run, and a stopped engine leaves no counts of the others", () => {
	const line = (message: string): EngineLine => ({ kind: "print", message });
	const passing = [
		line(" PASS  shared/coins.spec "),
		line("    ✓ adds (0 ms)"),
		line(
			"Test Suites: 1 passed, 1 total\nTests:       1 skipped, 2 passed, 3 total\nSnapshots:   0 total\nTime:        1.25 s\nRan all test suites.",
		),
		line("@jest 2 passed, 0 failed, 3 total"),
	];
	const failing = [
		line(" FAIL  shared/shop.spec "),
		line("  ● shop › sells"),
		line("Summary of all failing tests"),
		line(" FAIL  shared/shop.spec "),
		line(
			"Test Suites: 1 failed, 1 total\nTests:       1 failed, 1 passed, 2 total\nSnapshots:   0 total\nTime:        2 s\nRan all test suites matching.",
		),
		line("@jest 1 passed, 1 failed, 2 total"),
		{ kind: "error", message: JEST_FAILED },
	];
	const both = asOneRun([passing, failing]);
	assert.equal(headline(both, []), "3 passed, 1 failed, 5 total");
	assert.deepEqual(
		withoutPassed(both).map(({ message }) => message),
		[
			" FAIL  shared/shop.spec ",
			"  ● shop › sells",
			JEST_FAILED,
			"Test Suites: 1 failed, 1 passed, 2 total\nTests:       1 failed, 1 skipped, 3 passed, 5 total\nSnapshots:   0 total\nTime:        3.25 s\nRan all test suites.",
			"@jest 3 passed, 1 failed, 5 total",
		],
	);
	const stopped = asOneRun([passing, [error("server", "Script timeout")]]);
	assert.ok(!stopped.some(({ message }) => /@jest|Test Suites/.test(message)));
});

test("a spec passed when Jest says so of the file, not of a test in it", () => {
	const line = (message: string): EngineLine => ({ kind: "print", message });
	const output = [
		line("@spec A.coins.spec\t"),
		line("@spec A.coins.spec\tcoins adds"),
		line(" PASS  A/coins.spec "),
		line("    ✓ adds (0 ms)"),
		line("@spec A.shop.spec\t"),
		line("@spec A.shop.spec\tshop sells"),
		line(" FAIL  A/shop.spec "),
		line("    ✓ sells (0 ms)"),
	];
	assert.deepEqual(passedSpecs(output), ["A.coins.spec"]);
});

test("what the specs cost is taken out of what was printed", () => {
	const printed = { kind: "print", message: "coins" };
	const [output, work] = withoutWork([printed, { kind: "print", message: '@work {"ServerScriptService.a.spec":0.5}' }]);
	assert.deepEqual(output, [printed]);
	assert.deepEqual([...work], [["ServerScriptService.a.spec", 0.5]]);
});

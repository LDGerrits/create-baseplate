import assert from "node:assert/strict";
import { test } from "node:test";
import { type EngineLine, failuresIn, headline, JEST_FAILED } from "./test-report.ts";

const error = (side: string, message: string): EngineLine => ({ kind: "error", side, message });

test("an end-to-end test leads with the error that isn't a wait", () => {
	const output = [
		error("client", "coins:23: gave up after 120 s waiting for the server's checks"),
		error("server", "coins:40: expected 101 coins, got 100\nmore"),
	];
	assert.equal(headline(output, []), "coins:40: expected 101 coins, got 100");
});

test("when every error is a wait, the server's leads", () => {
	const output = [
		error("client", "coins:23: gave up after 120 s waiting for its own coin"),
		error("server", "coins:23: gave up after 90 s waiting for the minute's coin"),
	];
	assert.equal(headline(output, ["r-engine exited 1"]), "coins:23: gave up after 90 s waiting for the minute's coin");
	assert.equal(headline([error("client", "timed out waiting for the shop")], []), "timed out waiting for the shop");
});

test("failed specs lead with Jest's count", () => {
	const output = [{ kind: "print", message: "@jest 0 passed, 1 failed, 1 total" }, error("server", JEST_FAILED)];
	assert.equal(headline(output, ["r-engine exited 1", JEST_FAILED]), "0 passed, 1 failed, 1 total");
});

test("failed specs show the suites that failed, without those that passed and the totals", () => {
	const print = (message: string): EngineLine => ({ kind: "print", message });
	const passed = [print("PASS  a.spec"), print("  ✓ one")];
	const failed = [print("FAIL  b.spec"), print("  ✕ two\n    Expected: 3")];
	const totals = [print("Test Suites: 1 failed"), print("Time: 1 s")];
	const thrown = error("server", "shop:3: broke");
	assert.deepEqual(failuresIn([...passed, thrown, ...failed, ...passed, ...totals]), [thrown, ...failed]);
});

test("with no error to show, the problems are the headline", () => {
	assert.equal(headline([], ['the test never printed "@done"']), 'the test never printed "@done"');
});

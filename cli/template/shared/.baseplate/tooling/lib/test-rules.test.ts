import assert from "node:assert/strict";
import test from "node:test";
import { emptyTestErrors, strayTestErrors } from "./test-rules.ts";

test("only the files directly in tests/e2e count as run", () => {
	const dirs = ["tests", "projects/lobby/tests"];
	assert.deepEqual(
		strayTestErrors(["tests/e2e/shop.luau", "projects/lobby/tests/e2e/shop.luau", "src/a.luau"], dirs),
		[],
	);
	const stray = ["tests/shop.luau", "tests/e2e/shop/buy.luau", "projects/lobby/tests/e2e/shop.ts"];
	assert.equal(strayTestErrors(stray, dirs).length, 3);
	assert.match(strayTestErrors(stray, dirs)[1] ?? "", /Make it tests\/e2e\/buy\.luau/);
});

test("a Luau test with nothing in it fails", () => {
	assert.equal(emptyTestErrors("a.spec.luau", 'it("buys")').length, 1);
	assert.equal(emptyTestErrors("a.spec.luau", 'it("buys", function() end)').length, 1);
	assert.equal(emptyTestErrors("a.spec.luau", 'it("buys", function()\nend)').length, 1);
	assert.deepEqual(emptyTestErrors("a.spec.luau", 'it("buys (twice)", function()\n\texpect(1).toBe(1)\nend)'), []);
	assert.deepEqual(emptyTestErrors("a.spec.luau", '-- it("buys")'), []);
});

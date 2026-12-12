import assert from "node:assert/strict";
import { test } from "node:test";
import { sourceProblems } from "./source-problems.ts";

const output = [
	"src/server/Coins/CoinsService.ts: Remote `Buy` has no validators",
	"src/shared/Other.ts:12 uses ServerScriptService",
	"package.json: unrelated",
	"src/server/Coins/CoinsService.spec.ts: not written",
].join("\n");

test("keeps only the problems in the written files", () => {
	assert.deepEqual(sourceProblems(output, ["src/server/Coins/CoinsService.ts", "src/shared/Other.ts"]), [
		"src/server/Coins/CoinsService.ts: Remote `Buy` has no validators",
		"src/shared/Other.ts:12 uses ServerScriptService",
	]);
});

test("a file whose name starts like another is not matched", () => {
	assert.deepEqual(sourceProblems(output, ["src/server/Coins/CoinsService"]), []);
});

test("nothing written or nothing wrong means no problems", () => {
	assert.deepEqual(sourceProblems(output, []), []);
	assert.deepEqual(sourceProblems("", ["src/a.ts"]), []);
});

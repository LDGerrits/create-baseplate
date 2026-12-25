import assert from "node:assert/strict";
import { test } from "node:test";
import { hintsFor, ownProblems } from "./hints.ts";

test("a failed step shows only its own problems", () => {
	const error = "error[TS2307]: Cannot find module '../shared/slices'.\n  ╭▸ src/client/store.ts:3:24";
	const compiled = `  sloptor v3.0.3  ·  build  ·  game\n\n${error}\n\n      Failed game in 842 ms  ·  1 error  ·  1 file\n[compile] ERROR task failed\n`;
	assert.equal(ownProblems("compile", compiled, ["compile"]), error);
	assert.equal(ownProblems("compile", "[compile] ERROR task failed", ["compile"]), "[compile] ERROR task failed");

	const own = "src/client/store.ts:9  Unexpected constant condition.  no-constant-condition";
	const caused =
		"src/client/store.ts:13  Unsafe call of a type that could not be resolved.  @typescript-eslint/no-unsafe-call";
	const linted = `${own}\n${caused}\n\n✖ 2 problems\n`;
	assert.equal(
		ownProblems("lint", linted, ["compile", "lint"]),
		`${own}\n1 more where a type is missing: fix what compile reports first.`,
	);
	assert.equal(ownProblems("lint", linted, ["lint"]), linted);
});

test("names the fix for errors whose message doesn't say it, each once", () => {
	const output = [
		"error expectedMethodGotFunction: Attempted to assign non-method where method was expected.",
		"error TS2339: Property 'Humanoid' does not exist on type 'Model'.",
		"error TS2339: Property 'Torso' does not exist on type 'Model'.",
	].join("\n");
	const hints = hintsFor(output);
	assert.equal(hints.length, 2);
	assert.match(hints[0] ?? "", /write a method/);
	assert.match(hints[1] ?? "", /WaitForChild/);
});

test("an import of the game's own code from the project's root is no package problem", () => {
	const hints = hintsFor("error TS2307: Cannot find module 'server/coins' or its corresponding type declarations.");
	assert.equal(hints.length, 1);
	assert.match(hints[0] ?? "", /by its path from the file/);
});

test("a relative import that's missing is no package problem", () => {
	assert.deepEqual(
		hintsFor("error TS2307: Cannot find module './shop-service' or its corresponding type declarations."),
		[],
	);
	assert.equal(hintsFor("error TS2307: Cannot find module 'lodash' or its corresponding type declarations.").length, 1);
});

test("a reserved name gets one hint, however many there are", () => {
	const named = (name: string) =>
		`src/a.ts:3 roblox-ts/no-invalid-identifier: Avoid using '${name}' as an identifier, as it is a reserved keyword in Luau.`;
	const hints = hintsFor(
		[named("end"), named("next"), "src/a.ts:4 noReservedIdentifier: Cannot use identifier"].join("\n"),
	);
	assert.equal(hints.length, 1);
	assert.match(hints[0] ?? "", /`next` to `nextRound`/);
});

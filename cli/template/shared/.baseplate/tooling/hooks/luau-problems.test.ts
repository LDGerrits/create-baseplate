import assert from "node:assert/strict";
import { test } from "node:test";
import { luauLspLines, seleneProblems, styluaProblems } from "./luau-problems.ts";

const root = "/game";

test("reads StyLua's parse errors", () => {
	const output =
		"error: could not format file /game/src/A.luau: error parsing: \n - unexpected token `(` (1:11 to 1:12), expected an expression after `(`\n - unexpected token `=` (1:9 to 1:10), expected an expression\n";
	assert.deepEqual(styluaProblems(output, root), [
		"src/A.luau:1 stylua: unexpected token `(`, expected an expression after `(`",
		"src/A.luau:1 stylua: unexpected token `=`, expected an expression",
	]);
	assert.deepEqual(styluaProblems("", root), []);
});

test("reads Selene's diagnostics", () => {
	const output = [
		'{"type":"Diagnostic","severity":"Warning","code":"unused_variable","message":"x is assigned a value, but never used","primary_label":{"filename":"src/A.luau","span":{"start":6,"start_line":0,"start_column":6}},"notes":[],"secondary_labels":[]}',
		'{"type":"Diagnostic","severity":"Error","code":"undefined_variable","message":"`y` is not defined","primary_label":{"filename":"src/A.luau","span":{"start":41,"start_line":2}}}',
		"not json",
	].join("\n");
	assert.deepEqual(seleneProblems(output), [
		"src/A.luau:1 selene(unused_variable): x is assigned a value, but never used",
		"src/A.luau:3 selene(undefined_variable): `y` is not defined",
	]);
});

test("reads luau-lsp's problems as file:line, the instance left out, and keeps a message's further lines", () => {
	const output = [
		"── projects/lobby ──",
		"src/shared/Y.luau [game/ReplicatedStorage/Shared/Y](1,1): TypeError: Expected this to be 'number', but got 'string'",
		"tests/e2e/shop.luau(12,3): TypeError: Type 'Part' could not be converted into 'Model'",
		"caused by:",
		"  Part is not a Model",
	].join("\n");
	assert.deepEqual(luauLspLines(output), [
		"src/shared/Y.luau:1 TypeError: Expected this to be 'number', but got 'string'",
		"tests/e2e/shop.luau:12 TypeError: Type 'Part' could not be converted into 'Model'\ncaused by:\n  Part is not a Model",
	]);
	assert.deepEqual(luauLspLines(output, ["tests/e2e/shop.luau"]).length, 1);
	assert.deepEqual(luauLspLines("[ERROR] luau-lsp: not found"), ["[ERROR] luau-lsp: not found"]);
});

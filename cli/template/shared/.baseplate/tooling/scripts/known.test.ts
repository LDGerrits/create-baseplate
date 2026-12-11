import assert from "node:assert/strict";
import { test } from "node:test";
import {
	countByFile,
	editorProblems,
	judge,
	lintProblems,
	luauLspProblems,
	seleneProblems,
	sourceProblems,
	styluaProblems,
} from "./known.ts";

const counts = (read: ReturnType<typeof luauLspProblems>) => read && countByFile(read.problems);

test("luau-lsp's problems are counted by file, a message's further lines staying with it", () => {
	const read = luauLspProblems(
		[
			"src/a.luau(4,3): TypeError: Expected this to be exactly 'A', but got 'B'",
			"caused by:",
			"  Property 'w' is not compatible.",
			"Expected this to be exactly",
			"\t'(number) -> string'",
			"src\\a.luau(6,1): LocalUnused: Variable 'u' is never used; prefix with '_' to silence",
			"── lobby",
			"projects/common/src/b.lua(1,1): TypeError: no",
			"Hint: check the value before using it.",
		].join("\n"),
	);
	assert.deepEqual(counts(read), { "src/a.luau": 2, "projects/common/src/b.lua": 1 });
	assert.match(read?.problems[0]?.text ?? "", /caused by:\n {2}Property 'w'/);
	assert.deepEqual(read?.notes, ["Hint: check the value before using it."]);
});

test("luau-lsp names a mounted script's instance between its path and the position", () => {
	const read = luauLspProblems(
		"src/a.luau(2,7): LocalUnused: x\nsrc/server/Old.server.luau [game/ServerScriptService/Old](2,1): TypeError: no",
	);
	assert.deepEqual(counts(read), { "src/a.luau": 1, "src/server/Old.server.luau": 1 });
});

test("a line that looks like a problem, but not one it can place in a file, isn't taken as more of the last", () => {
	assert.equal(
		luauLspProblems("src/a.luau(1,1): TypeError: no\ngame/ServerScriptService/Old(2,1): TypeError: no"),
		undefined,
	);
});

test("luau-lsp output that isn't all problems in files can't be counted", () => {
	const problem = "src/a.luau(1,1): TypeError: no";
	for (const output of [
		"Cannot get /game/nope.luau: path does not exist",
		"Roblox's types for luau-lsp are missing: run `mise run generate`.",
		`.luaurc: Expected field key at line 1, got 'bad' instead\n${problem}`,
		`${problem}\n[ERROR] Failed to read definitions file types.d.luau`,
		`${problem}\nCannot get /game/nope.luau: path does not exist`,
		`${problem}\n── game\nthe sourcemap: failed`,
		"",
	]) {
		assert.equal(luauLspProblems(output), undefined, output);
	}
});

test("selene's quiet output is counted by file, and only when its own totals agree", () => {
	const output = [
		"src/c.luau:1:7: error[parse_error]: unexpected token `=`",
		"src/c.luau:1:7: error[parse_error]: unexpected token `=`",
		"src/a.luau:3:7: warning[unused_variable]: unused is assigned a value, but never used",
		"Results:",
		"0 errors",
		"1 warnings",
		"2 parse errors",
	].join("\n");
	assert.deepEqual(counts(seleneProblems(output)), { "src/c.luau": 2, "src/a.luau": 1 });
	assert.equal(seleneProblems(output.replace("1 warnings", "2 warnings")), undefined);
	assert.equal(seleneProblems("ERROR: Could not collect standard library: unknown field"), undefined);
	assert.equal(seleneProblems(`thread 'main' panicked\n${output}`), undefined);
});

test("StyLua's JSON is counted a mismatch at a time, whether or not its values are on lines of their own", () => {
	const mismatch = { original_start_line: 2, original: "x", expected: "y" };
	const parseError = { type: "parse_error", filename: "./src/c.luau", message: "unexpected token {" };
	const output = `${JSON.stringify([parseError])}${JSON.stringify({ file: "src/b.luau", mismatches: [mismatch, mismatch] })}\n${JSON.stringify({ file: "src\\a.luau", mismatches: [mismatch] })}\n`;
	const read = styluaProblems(output);
	assert.deepEqual(counts(read), { "src/c.luau": 1, "src/b.luau": 2, "src/a.luau": 1 });
	assert.match(read?.problems[1]?.text ?? "", /^src\/b\.luau:3: not formatted/);
	assert.equal(styluaProblems(`${output}error: no config`), undefined);
	assert.equal(styluaProblems("error: invalid value 'json'"), undefined);
});

test("the editor's errors are counted by source file, and one in a config file can't be", () => {
	const summary = (count: number) =>
		`${count} error${count === 1 ? "" : "s"} the editor shows, which the check's other steps passed.`;
	assert.deepEqual(counts(editorProblems(`src/a.ts:1:2: no\nsrc/a.ts:3:1: no\n${summary(2)}`)), { "src/a.ts": 2 });
	assert.equal(editorProblems(`tsconfig.json:3:1: Unknown compiler option\n${summary(1)}`), undefined);
	assert.equal(editorProblems("src/a.ts:1:2: no"), undefined, "without its total, it stopped partway");
	assert.equal(editorProblems("Error: tsserver gave no diagnostics in 120 s"), undefined);
});

test("ESLint's problems are counted by file, and a crash can't be", () => {
	const output =
		"src/a.ts:1  Unexpected any.  @typescript-eslint/no-explicit-any\nsrc/a.ts:2  Parsing error: x  \n\n✖ 2 problems";
	assert.deepEqual(counts(lintProblems(output)), { "src/a.ts": 2 });
	assert.equal(lintProblems("Oops! Something went wrong! :(\n\nESLint: 9.0.0"), undefined);
});

const read = (...files: string[]) => ({
	problems: files.map((file, i) => ({ file, text: `${file}:${i}` })),
	notes: [],
});

test("problems recorded for a file pass, however few are left", () => {
	assert.deepEqual(judge(read("a", "a", "b"), { a: 2, b: 1 }), { ok: true, allowed: 3 });
	assert.deepEqual(judge(read("a"), { a: 2, b: 1 }), { ok: true, allowed: 1 });
});

test("a file with none recorded fails, and only its problems are shown", () => {
	const result = judge(read("a", "new"), { a: 1 });
	assert.equal(result.ok, false);
	const report = result.ok ? "" : result.report;
	assert.match(report, /^new: 1 problem, and none recorded\nnew:1$/m);
	assert.doesNotMatch(report, /^a:0$/m);
	assert.match(report, /--include-off/);
});

test("more problems than recorded in a file fails, and shows all of that file's", () => {
	const result = judge(read("a", "a", "b"), { a: 1, b: 1 });
	const report = result.ok ? "" : result.report;
	assert.match(report, /^a: 2 problems, 1 recorded\na:0\na:1$/m);
	assert.doesNotMatch(report, /^b:2$/m);
});

test("a crash after some problems is never read as more of the last one", () => {
	for (const failure of [
		"[ERROR] luau-lsp stopped before it finished (SIGSEGV).",
		"Sourcemap parsing failed, sourcemap is not loaded: x",
	]) {
		assert.equal(luauLspProblems(`src/a.luau(1,1): TypeError: no\n${failure}`), undefined);
	}
});

test("source rules are counted by file, so an old problem doesn't turn the others off", () => {
	const read = sourceProblems(
		[
			"src/a.luau:3: `:: any` turns the type checker off.",
			"src/a.luau: nothing requires AService.",
			".luaurc: the game's code is type-checked in strict mode.",
		].join("\n"),
	);
	assert.deepEqual(countByFile(read?.problems ?? []), { "src/a.luau": 2, ".luaurc": 1 });
	assert.equal(sourceProblems("TypeError: cannot read properties of undefined\n    at check-sources.ts"), undefined);
});

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { gameSettings } from "../lib/game.ts";
import { filesToCheck } from "./edit.ts";
import { causesOf, compilerProblems, fixedNote, othersNote } from "./edited.ts";
import { guardReason } from "./guard.ts";
import type { Payload } from "./payload.ts";

const root = "/game";
const starterGame = {
	managed: "full",
	multiPlace: false,
	template: false,
	packageManager: "pnpm",
	adopted: false,
	compiler: "none",
} as const;
const reason = (payload: Payload) => guardReason(payload, root, root, starterGame);

test("blocks edits to generated files, whatever the tool calls its path", () => {
	const edits: Payload[] = [
		{ tool_name: "Edit", tool_input: { file_path: "/game/out/app/main.server.luau" } }, // Claude Code
		{ tool_name: "Write", tool_input: { path: "game.project.json" } }, // Cursor
		{ tool_name: "Write", tool_input: { path: "projects/lobby/world.project.json" } },
		{ toolName: "edit", toolArgs: '{"path":"/game/src/world.d.ts","old_str":"a","new_str":"b"}' }, // Copilot
		{ toolName: "create", toolArgs: { path: "build/game.rbxl", file_text: "" } }, // Copilot
		{ tool_name: "write_file", tool_input: { file_path: "game.project.json", content: "{}" } }, // Gemini CLI
		{ tool_name: "replace", tool_input: { file_path: "include/RuntimeLib.lua", old_string: "", new_string: "" } },
		{ tool_name: "apply_patch", tool_input: { command: "*** Begin Patch\n*** Update File: out/x.luau\n" } }, // Codex
	];
	for (const payload of edits) assert.match(reason(payload) ?? "", /is generated/, JSON.stringify(payload));
	assert.equal(reason({ tool_name: "Edit", tool_input: { file_path: "/game/src/app/app.tsx" } }), undefined);
	assert.equal(
		reason({ tool_name: "Edit", tool_input: { file_path: "projects/common/world/default.project.json" } }),
		undefined,
	);
	assert.equal(reason({ toolName: "edit", toolArgs: { path: "src/features/shop/server/x.ts" } }), undefined);
});

test("checks only the project's own files that Biome or StyLua formats, not generated ones", () => {
	const files = [
		"/game/src/a.ts",
		"src/a.ts",
		"src/app/app.tsx",
		"/game/tsconfig.json",
		"README.md",
		"tests/e2e/shop.luau",
		"/elsewhere/x.ts",
		"../x.ts",
		"out/app/main.server.luau",
		"include/Promise.ts",
		"game.project.json",
		"node_modules/x/index.js",
	];
	assert.deepEqual(filesToCheck(files, root, root), [
		"src/a.ts",
		"src/app/app.tsx",
		"tsconfig.json",
		"tests/e2e/shop.luau",
	]);
	assert.deepEqual(filesToCheck(["b.ts", "../c.ts"], root, "/game/src"), ["src/b.ts", "c.ts"]);
});

test("an agent can't turn off a step of the check, but can turn one back on", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-steps-"));
	fs.mkdirSync(path.join(root, ".baseplate"));
	const record = { language: "luau", adopted: "agents", check: { off: { compile: "failing when adopted" } } };
	const text = `${JSON.stringify(record, null, "\t")}\n`;
	const recordFile = path.join(root, ".baseplate", "project.json");
	const edit = (tool_input: Record<string, unknown>, tool_name = "Edit") => {
		fs.writeFileSync(recordFile, text);
		return guardReason({ tool_name, tool_input: { file_path: ".baseplate/project.json", ...tool_input } }, root, root);
	};
	assert.match(
		edit({
			old_string: '"compile": "failing when adopted"',
			new_string: '"compile": "failing when adopted", "lint": "x"',
		}) ?? "",
		/step `lint` is the user's call/,
	);
	assert.equal(
		edit({ old_string: '"compile": "failing when adopted"', new_string: "" }),
		undefined,
		"turning a step back on",
	);
	assert.match(
		guardReason(
			{ tool_name: "Bash", tool_input: { command: "node .baseplate/tooling/scripts/baseline.ts" } },
			root,
			root,
		) ?? "",
		/user's call/,
	);
	const settings = { ...gameSettings(root), packageManager: "npm" as const, compiler: "rbxtsc" as const };
	const bash = (command: string) => guardReason({ tool_name: "Bash", tool_input: { command } }, root, root, settings);
	assert.match(bash("pnpm add left-pad") ?? "", /npm's/);
	assert.equal(bash("npm install left-pad"), undefined);
	assert.equal(bash("rbxtsc -w"), undefined, "the project's own compiler");
});

// Sloptor 3's output, as`mise run --quiet compile` prints it: type errors, and roblox-ts's own
// errors, which it reports only once the types check.
const SLOPTOR_TYPES = `  sloptor v3.0.0  ·  build  ·  ts-game

error[TS2322]: Type 'string' is not assignable to type 'number'.
  ╭▸ src/shared/probe.ts:2:2
  │
2 │     return a;
  │     ━━━━━━
  ╰╴

error[TS2322]: Type 'number' is not assignable to type 'string'.
  ╭▸ src/shared/probe2.ts:1:7
  │
1 │ const s: string = 5;
  │       ━
  ╰╴

error[TS2309]: An export assignment cannot be used in a module with other exported elements.
  ╭▸ src/shared/probe2.ts:2:1
  │
2 │ export = s;
  │ ━━━━━━━━━━━
  ╰╴

      Failed ts-game in 680 ms  ·  3 errors  ·  2 files
[compile] ERROR task failed`;
const SLOPTOR_ROBLOX_TS = `  sloptor v3.0.0  ·  build  ·  ts-game

error[noForInStatement]: for-in loop statements are not supported!
  ╭▸ src/shared/probe.ts:4:2
  │
4 │     for (const i in m) print(i);
  │     ━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  ╰╴

      Failed ts-game in 296 ms  ·  1 error  ·  1 file
[compile] ERROR task failed`;

test("leaves out the problems another one causes", () => {
	const syntax = "src/a.ts:3 TS1005: ')' expected.";
	assert.deepEqual(
		causesOf([syntax, syntax, "src/a.ts:9 TS2304: Cannot find name 'x'."], ["src/a.ts:3 error: Parsing error"]),
		[syntax],
	);
	const missing = "src/b.ts:1 TS2307: Cannot find module './gone'.";
	const own = "src/b.ts:4 @typescript-eslint/no-unsafe-assignment: Unsafe assignment of an any value.";
	assert.deepEqual(
		causesOf(
			[missing],
			["src/b.ts:3 @typescript-eslint/no-unsafe-call: Unsafe call of a type that could not be resolved.", own],
		),
		[missing, own],
	);
	assert.deepEqual(causesOf([], [own]), [own]);
	const untyped = "src/b.ts:4 TS7006: Parameter 'vertex' implicitly has an 'any' type.";
	assert.deepEqual(causesOf([untyped], [own]), [untyped], "an any value on the line that lacks a type");
	const compiler = "src/b.ts:7 noReservedIdentifier: Cannot use identifier reserved for compiler internal usage.";
	const reserved = "src/b.ts:7 roblox-ts/no-invalid-identifier: Avoid using 'string' as an identifier.";
	assert.deepEqual(causesOf([compiler], [reserved]), [reserved], "the one that names it");
	assert.deepEqual(causesOf([compiler], []), [compiler]);
});

test("leaves out TypeScript's advice to add JavaScript's own library", () => {
	assert.deepEqual(
		compilerProblems(
			"error[TS2584]: Cannot find name 'console'. Do you need to change your target library? Try changing the 'lib' compiler option to include 'dom'.\n  ╭▸ src/a.ts:3:1",
		),
		["src/a.ts:3 TS2584: Cannot find name 'console'."],
	);
});

test("reads the compiler's errors as one line each", () => {
	assert.deepEqual(compilerProblems(SLOPTOR_TYPES), [
		"src/shared/probe.ts:2 TS2322: Type 'string' is not assignable to type 'number'.",
		"src/shared/probe2.ts:1 TS2322: Type 'number' is not assignable to type 'string'.",
		"src/shared/probe2.ts:2 TS2309: An export assignment cannot be used in a module with other exported elements.",
	]);
	assert.deepEqual(compilerProblems(SLOPTOR_ROBLOX_TS), [
		"src/shared/probe.ts:4 noForInStatement: for-in loop statements are not supported!",
	]);
	assert.deepEqual(
		compilerProblems("src/a.ts:3:5 - error TS2322: Type 'string' is not assignable to type 'number'."),
		["src/a.ts:3 TS2322: Type 'string' is not assignable to type 'number'."],
		"rbxtsc's",
	);
	assert.match(othersNote(["src/b.ts:1 TS2322: x"])[0] ?? "", /files you didn't just write[\s\S]*src\/b\.ts:1/);
	assert.deepEqual(othersNote([]), []);
});

test("names the ESLint fixes it applied, which can change what code does", () => {
	assert.deepEqual(fixedNote([]), []);
	assert.match(fixedNote(["roblox-ts/no-null"])[0] ?? "", /ESLint rewrote .*roblox-ts\/no-null/);
});

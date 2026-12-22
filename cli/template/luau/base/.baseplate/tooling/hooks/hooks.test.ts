import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { filesToCheck } from "./edit.ts";
import { sourcemapFiles, sourcemapStale } from "./edited.ts";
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
		{ tool_name: "Edit", tool_input: { file_path: "/game/Packages/React.lua" } }, // Claude Code
		{ tool_name: "Write", tool_input: { path: "game.project.json" } }, // Cursor
		{ tool_name: "Write", tool_input: { path: "projects/lobby/world.project.json" } },
		{ toolName: "edit", toolArgs: '{"path":"/game/sourcemap.json","old_str":"a","new_str":"b"}' }, // Copilot
		{ toolName: "create", toolArgs: { path: "build/game.rbxl", file_text: "" } }, // Copilot
		{ tool_name: "write_file", tool_input: { file_path: "game.project.json", content: "{}" } }, // Gemini CLI
		{ tool_name: "replace", tool_input: { file_path: "wally.lock", old_string: "", new_string: "" } },
		{ tool_name: "apply_patch", tool_input: { command: "*** Begin Patch\n*** Update File: DevPackages/Jest.lua\n" } }, // Codex
	];
	for (const payload of edits) assert.match(reason(payload) ?? "", /is generated/, JSON.stringify(payload));
	assert.equal(reason({ tool_name: "Edit", tool_input: { file_path: "/game/src/app/client/Start.luau" } }), undefined);
	assert.equal(reason({ toolName: "edit", toolArgs: { path: "src/features/shop/server/X.luau" } }), undefined);
	assert.equal(reason({ tool_name: "Edit", tool_input: { file_path: "/game/wally.toml" } }), undefined);
	assert.equal(
		reason({ tool_name: "Edit", tool_input: { file_path: "projects/common/world/default.project.json" } }),
		undefined,
	);
});

test("checks only the project's own files that StyLua or Biome formats, not generated ones", () => {
	const files = [
		"/game/src/A.luau",
		"src/A.luau",
		"src/app/client/Start.luau",
		"/game/wally.toml",
		"/game/scripts/test.ts",
		"biome.json",
		"README.md",
		"tests/e2e/shop.luau",
		"/elsewhere/X.luau",
		"../X.luau",
		"Packages/React.lua",
		"DevPackages/_Index/x/init.lua",
		"game.project.json",
		"sourcemap.json",
		"node_modules/x/index.js",
	];
	assert.deepEqual(filesToCheck(files, root, root), [
		"src/A.luau",
		"src/app/client/Start.luau",
		"scripts/test.ts",
		"biome.json",
		"tests/e2e/shop.luau",
	]);
	assert.deepEqual(filesToCheck(["B.luau", "../C.luau"], root, "/game/src"), ["src/B.luau", "C.luau"]);
});

test("an agent can't turn off a step of the check, but can turn one back on", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-steps-"));
	fs.mkdirSync(path.join(root, ".baseplate"));
	const record = { language: "luau", adopted: "agents", check: { off: { analyze: "failing when adopted" } } };
	const text = `${JSON.stringify(record, null, "\t")}\n`;
	const recordFile = path.join(root, ".baseplate", "project.json");
	const edit = (tool_input: Record<string, unknown>, tool_name = "Edit") => {
		fs.writeFileSync(recordFile, text);
		return guardReason({ tool_name, tool_input: { file_path: ".baseplate/project.json", ...tool_input } }, root, root);
	};
	assert.match(
		edit({
			old_string: '"analyze": "failing when adopted"',
			new_string: '"analyze": "failing when adopted", "selene": "x"',
		}) ?? "",
		/step `selene` is the user's call/,
	);
	assert.equal(
		edit({ old_string: '"analyze": "failing when adopted"', new_string: "" }),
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
});

test("the sourcemap is stale after an edit that adds code, changes the world or the routes", () => {
	const sourcemap = {
		name: "game",
		filePaths: ["game.project.json"],
		children: [
			{ name: "Shop", filePaths: ["src/features/shop/server/Shop.luau"] },
			{ name: "Ui", filePaths: ["src\\app\\client\\Ui.luau"] },
			{ name: "Lobby", filePaths: ["/game/projects/lobby/src/app/server/Main.server.luau"] },
			{ name: "Pkg", filePaths: ["DevPackages/_Index/x/src/Controls/Util.luau"] },
		],
	};
	const known = new Set([
		...sourcemapFiles(sourcemap, ""),
		...sourcemapFiles({ filePaths: ["src/Place.luau"] }, "projects/lobby"),
	]);
	const stale = (...files: string[]) => sourcemapStale(files, known, "/game", ["src", "projects/lobby/src"]);
	assert.equal(stale("src/features/shop/server/Shop.luau"), false, "a file it lists");
	assert.equal(stale("src/app/client/Ui.luau"), false, "written on Windows");
	assert.equal(stale("projects/lobby/src/app/server/Main.server.luau"), false, "listed by its absolute path");
	assert.equal(stale("projects/lobby/src/Place.luau"), false, "listed by a place's own sourcemap");
	assert.equal(stale("src/features/shop/server/New.luau"), true, "a new module");
	assert.equal(stale("src/Controls/Util.luau"), true, "a new module whose path ends a package's");
	assert.equal(stale("src/features/shop/shared/Config.model.json"), true, "a new Rojo model");
	assert.equal(stale("world/Workspace/Part.model.json"), true);
	assert.equal(stale("projects/lobby/world/Workspace/Part.model.json"), true);
	assert.equal(stale("default.project.json"), true, "a code project written by hand");
	assert.equal(
		stale("tests/e2e/shop.luau", ".baseplate/tooling/scripts/x.ts", "biome.json"),
		false,
		"outside the game's instances",
	);
	assert.equal(sourcemapStale(["src/New.luau"], new Set(), "/game", ["src"]), false, "no sourcemap to update yet");
	assert.equal(
		sourcemapStale(["lib/New.luau"], known, "/game", ["lib"]),
		true,
		"a folder a hand-written project mounts",
	);
	assert.equal(sourcemapStale(["src/New.luau"], known, "/game", ["lib"]), false, "a folder it doesn't mount");
});

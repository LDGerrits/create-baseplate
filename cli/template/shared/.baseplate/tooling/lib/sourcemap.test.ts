import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeSourcemaps, type SourcemapNode } from "./sourcemap.ts";

const folder = (name: string, children: SourcemapNode[]): SourcemapNode => ({ name, className: "Folder", children });
const module = (name: string, file: string): SourcemapNode => ({ name, className: "ModuleScript", filePaths: [file] });

test("merges places by instance path, keeping each place's own files", () => {
	const game = folder("game", [
		folder("shared", [module("Coins", "projects/common/src/Coins.luau")]),
		module("App", "projects/game/src/App.luau"),
	]);
	const lobby = folder("game", [
		folder("shared", [module("Coins", "projects/common/src/Coins.luau")]),
		module("Lobby", "projects/lobby/src/Lobby.luau"),
		module("App", "projects/lobby/src/App.luau"),
	]);
	assert.deepEqual(
		mergeSourcemaps([game, lobby]),
		folder("game", [
			folder("shared", [module("Coins", "projects/common/src/Coins.luau")]),
			module("App", "projects/game/src/App.luau"),
			module("Lobby", "projects/lobby/src/Lobby.luau"),
			module("App", "projects/lobby/src/App.luau"),
		]),
	);
	assert.equal(mergeSourcemaps([]), undefined);
});

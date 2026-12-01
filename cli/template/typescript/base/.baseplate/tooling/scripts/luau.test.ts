import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { luauFolders, placeFolders } from "./luau.ts";

test("finds no folder in a game without Luau files of its own", () => {
	const files = ["src/app/server/main.server.ts", "tests/e2e/.gitkeep", "out/app/server/main.server.luau"];
	assert.deepEqual(luauFolders(files, ["src", "tests"]), []);
});

test("finds the folders that hold a .luau file", () => {
	const files = [
		"src/game/mod/server/mod.luau",
		"tests/e2e/shop.luau",
		"out/a.luau",
		".baseplate/tooling/scripts/check-place.luau",
	];
	assert.deepEqual(luauFolders(files, ["src", "tests"]), ["src", "tests"]);
	assert.deepEqual(luauFolders(files, ["src"]), ["src"]);
	assert.deepEqual(luauFolders(files, ["src", "missing"]), ["src"]);
});

test("keeps the folders it is given, such as each place's and the shared code's", () => {
	const files = ["projects/common/src/mod.luau", "projects/lobby/tests/e2e/lobby.luau", "projects/game/src/app/x.ts"];
	assert.deepEqual(luauFolders(files, ["projects/common/src", "projects/game/src", "projects/lobby/tests"]), [
		"projects/common/src",
		"projects/lobby/tests",
	]);
});

test("a place's folders are found on Windows, where the relative path has backslashes", () => {
	const folders = ["projects/lobby/src", "projects/lobby/tests", "projects/arena/src", "projects/common/src"];
	const lobby = ["projects/lobby/src", "projects/lobby/tests", "projects/common/src"];
	assert.deepEqual(placeFolders("/game", "/game/projects/lobby", folders), lobby);
	assert.deepEqual(placeFolders("C:\\game", "C:\\game\\projects\\lobby", folders, path.win32), lobby);
	assert.deepEqual(placeFolders("C:\\game", "C:\\game", folders, path.win32), folders, "the root place has all");
});

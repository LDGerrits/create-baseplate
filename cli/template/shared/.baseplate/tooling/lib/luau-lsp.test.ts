import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { analyzeFolder, fromRoot } from "./luau-lsp.ts";

test("analyzes through a link without other letters on Windows, and in the folder itself elsewhere", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "luau-lsp-"));
	const game = path.join(dir, "Jürgen", "rush");
	fs.mkdirSync(game, { recursive: true });
	assert.equal(analyzeFolder(game, "darwin", dir), game);
	assert.equal(analyzeFolder("C:\\Games\\coin rush", "win32", dir), "C:\\Games\\coin rush");
	const link = analyzeFolder(game, "win32", dir);
	assert.match(path.relative(dir, link), /^baseplate[\\/]\w+$/);
	assert.equal(fs.realpathSync(link), fs.realpathSync(game));
	assert.equal(analyzeFolder(game, "win32", dir), link);
	// A link left by a folder that has moved leads nowhere.
	fs.rmSync(link);
	fs.symlinkSync(path.join(dir, "gone"), link, "junction");
	assert.equal(fs.realpathSync(analyzeFolder(game, "win32", dir)), fs.realpathSync(game));
	// Windows makes a junction as an empty folder first, and an ended run may have left it at that.
	fs.rmSync(link);
	fs.mkdirSync(link);
	assert.equal(fs.realpathSync(analyzeFolder(game, "win32", dir)), fs.realpathSync(game));
	assert.deepEqual(fs.readdirSync(path.dirname(link)), [path.basename(link)], "nothing else is left there");
	fs.rmSync(dir, { recursive: true, force: true });
});

test("names a problem's file from the root, however luau-lsp wrote it", () => {
	const root = "C:\\Games\\rush";
	assert.equal(
		fromRoot("c:\\Games\\rush\\src\\a.luau [game/ReplicatedStorage/a](2,23): TypeError: no", root, path.win32),
		"src/a.luau [game/ReplicatedStorage/a](2,23): TypeError: no",
	);
	assert.equal(
		fromRoot("/games/rush/projects/hub/src/a.luau(2,23): TypeError: no", "/games/rush", path.posix),
		"projects/hub/src/a.luau(2,23): TypeError: no",
	);
	assert.equal(fromRoot("[ERROR] Failed to load it", root, path.win32), "[ERROR] Failed to load it");
});

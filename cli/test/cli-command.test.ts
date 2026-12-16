import assert from "node:assert/strict";
import { test } from "node:test";
import { shellWord } from "../src/base/cli-command.ts";

test("a word is quoted where its shell would read it otherwise", () => {
	assert.equal(shellWord("my-game/src", "linux"), "my-game/src");
	assert.equal(shellWord("a\\b", "linux"), "'a\\b'", "a backslash escapes outside Windows");
	assert.equal(shellWord("C:\\games\\coin-rush", "win32"), "C:\\games\\coin-rush");
	assert.equal(shellWord("my game", "linux"), "'my game'");
	assert.equal(shellWord("my game", "win32"), '"my game"');
});

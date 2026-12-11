import assert from "node:assert/strict";
import { test } from "node:test";
import { findGui, parseAction } from "./play-actions.ts";

test("each action is a word and what it acts on", () => {
	assert.deepEqual(parseAction("wait 2"), { do: "wait", seconds: 2 });
	assert.deepEqual(parseAction("key W 1.5"), { do: "key", key: "W", seconds: 1.5 });
	assert.deepEqual(parseAction("key Space"), { do: "key", key: "Space", seconds: 0.1 });
	assert.deepEqual(parseAction("click Buy a sword"), { do: "click", target: "Buy a sword" });
	assert.deepEqual(parseAction("shot"), { do: "shot", name: "shot" });
	assert.deepEqual(parseAction("server return 1 + 1"), { do: "eval", side: "server", source: "return 1 + 1" });
});

test("what play can't do is said, not guessed", () => {
	for (const wrong of ["wait", "wait soon", "key", "key W 1 2", "click", "shot ../x", "server", "dance"]) {
		assert.equal(typeof parseAction(wrong), "string", wrong);
	}
	assert.match(parseAction("dance") as string, /"key W 1\.5"/);
});

test("a click's target can't break out of its Luau string", () => {
	assert.match(findGui('a"\\b'), /local want = "a\\"\\\\b"\n/);
});

test("touch names a part", () => {
	assert.deepEqual(parseAction("touch Workspace.Coins.Coin"), { do: "touch", target: "Workspace.Coins.Coin" });
	assert.equal(typeof parseAction("touch"), "string");
});

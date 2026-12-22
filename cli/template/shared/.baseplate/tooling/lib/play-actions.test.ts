import assert from "node:assert/strict";
import { test } from "node:test";
import { findGui, parseAction, pointOf } from "./play-actions.ts";

test("each action is a word and what it acts on", () => {
	assert.deepEqual(parseAction("wait 2"), { do: "wait", seconds: 2 });
	assert.deepEqual(parseAction("key W 1.5"), { do: "key", keys: ["W"], seconds: 1.5 });
	assert.deepEqual(parseAction("key Space"), { do: "key", keys: ["Space"], seconds: 0.1 });
	assert.deepEqual(parseAction("key W+Space 2"), { do: "key", keys: ["W", "Space"], seconds: 2 });
	assert.deepEqual(parseAction("click Buy a sword"), { do: "click", target: "Buy a sword" });
	assert.deepEqual(parseAction("drag 480,270 600,270"), { do: "drag", from: "480,270", to: "600,270" });
	assert.deepEqual(parseAction("drag Volume knob 600, 270"), { do: "drag", from: "Volume knob", to: "600, 270" });
	assert.deepEqual(parseAction("shot"), { do: "shot", name: "shot" });
	assert.deepEqual(parseAction("server return 1 + 1"), { do: "eval", side: "server", source: "return 1 + 1" });
});

test("what play can't do is said, not guessed", () => {
	for (const wrong of [
		"wait",
		"wait soon",
		"key",
		"key W 1 2",
		"key W+",
		"click",
		"shot ../x",
		"shot all",
		"server",
		"dance",
	]) {
		assert.equal(typeof parseAction(wrong), "string", wrong);
	}
	for (const wrong of ["drag", "drag 1,2", "drag 1,2 Bin"]) assert.equal(typeof parseAction(wrong), "string", wrong);
	assert.match(parseAction("dance") as string, /"key W 1\.5"/);
});

test("a click's target can't break out of its Luau string", () => {
	assert.match(findGui('a"\\b'), /local want = "a\\"\\\\b"\n/);
});

test("touch names a part", () => {
	assert.deepEqual(parseAction("touch Workspace.Coins.Coin"), { do: "touch", target: "Workspace.Coins.Coin" });
	assert.equal(typeof parseAction("touch"), "string");
});

test("a point is two whole numbers", () => {
	assert.deepEqual(pointOf("480,270"), [480, 270]);
	assert.deepEqual(pointOf("480 , 270"), [480, 270]);
	assert.equal(pointOf("Buy 2,3"), undefined);
});

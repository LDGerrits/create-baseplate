import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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

test("a press, a movement and a release are actions of their own", () => {
	assert.deepEqual(parseAction("press Volume knob"), { do: "press", target: "Volume knob" });
	assert.deepEqual(parseAction("move 600,270 1.5"), { do: "move", to: "600,270", seconds: 1.5 });
	assert.deepEqual(parseAction("move 600, 270"), { do: "move", to: "600, 270", seconds: 0 });
	assert.deepEqual(parseAction("move 600, 270 .5"), { do: "move", to: "600, 270", seconds: 0.5 });
	assert.deepEqual(parseAction("move Slot 2 1"), { do: "move", to: "Slot 2", seconds: 1 });
	assert.deepEqual(parseAction("release"), { do: "release" });
	for (const wrong of ["press", "move", "release Knob", "move Bin 9999"])
		assert.equal(typeof parseAction(wrong), "string", wrong);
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

test("client code can't require the modules a player only has a copy of", () => {
	const refused = parseAction("client return require(game.StarterPlayer.StarterPlayerScripts.store).store:getState()");
	assert.match(refused as string, /game\.Players\.LocalPlayer\.PlayerScripts/);
	const character = parseAction("client require(game.StarterPlayer.StarterCharacterScripts.Run).stop()");
	assert.match(character as string, /game\.Players\.LocalPlayer\.Character/);
	for (const fine of [
		"client return require(game.Players.LocalPlayer.PlayerScripts.store)",
		"client return #game.StarterPlayer.StarterPlayerScripts:GetChildren()",
		"server return require(game.StarterPlayer.StarterPlayerScripts.store)",
	])
		assert.equal(typeof parseAction(fine), "object", fine);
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

/** What a press on `target` misses by in the GUI that `build` makes in `screen`, or "pressed". */
function pressOn(target: string, build: string): string {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "play-actions-"));
	try {
		const harness = path.join(dir, "press.luau");
		fs.writeFileSync(
			harness,
			`return function()
	local screen = Instance.new("ScreenGui")
	screen.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
	local function add(class, name, parent, x, y, width, height, text)
		local gui = Instance.new(class)
		gui.Name, gui.Position, gui.Size = name, UDim2.fromOffset(x, y), UDim2.fromOffset(width, height)
		if class ~= "Frame" then gui.Text = text or "" end
		gui.Parent = parent
		return gui
	end
	${build}
	screen.Parent = game:GetService("Players").LocalPlayer.PlayerGui
	for _ = 1, 3 do task.wait() end
	local found, _, why = (function() ${findGui(target, true)} end)()
	print("press: " .. (if found then "pressed" else tostring(why)))
end`,
		);
		const run = spawnSync("r-engine", ["run", "--harness", harness, "--seconds", "0.5", "--offline"], {
			encoding: "utf8",
		});
		return /"press: (.*?)"/.exec(run.stdout)?.[1] ?? `${run.error ?? ""}${run.stdout}${run.stderr}`;
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

test("a clear button laid over a drawing takes the press meant for the drawing's label", () => {
	const area = `
		local area = add("Frame", "Area", screen, 100, 100, 200, 60)
		local look = add("Frame", "Look", area, 0, 0, 200, 60)
		add("TextLabel", "Label", look, 20, 10, 160, 40, "New pet")`;
	const touch = `add("TextButton", "Touch", area, -6, -6, 212, 72)`;
	assert.equal(pressOn("New pet", `${area}\n${touch}`), "pressed");
	assert.equal(pressOn("Look", `${area}\n${touch}`), "pressed");
	assert.equal(
		pressOn("New pet", `${area}\n${touch}\nadd("TextButton", "Star", area, 180, 0, 20, 20)`),
		"pressed",
		"with another button in its corner",
	);
	assert.equal(
		pressOn("New pet", `${area}\n${touch}\nadd("TextButton", "Panel", screen, 0, 0, 900, 500).ZIndex = 5`),
		"is covered by Panel",
		"under another part of the screen",
	);
});

test("a button that isn't there for what it covers keeps the press from it", () => {
	const shop = `
		local shop = add("Frame", "Shop", screen, 100, 100, 300, 200)
		add("TextLabel", "Title", shop, 0, 0, 300, 40, "Pets")
		add("TextButton", "Buy", shop, 50, 100, 200, 50, "Buy")`;
	assert.equal(pressOn("Pets", shop), "pressed");
	assert.equal(
		pressOn("Pets", `${shop}\nadd("TextButton", "Close", shop, 140, 5, 30, 30, "X")`),
		"is covered by Close (X)",
	);
	const backdrop = `${shop}\nadd("TextButton", "Backdrop", screen, 0, 0, 900, 500)`;
	assert.equal(pressOn("Pets", backdrop), "is covered by Backdrop");
	assert.equal(pressOn("Buy", backdrop), "is covered by Backdrop");
});

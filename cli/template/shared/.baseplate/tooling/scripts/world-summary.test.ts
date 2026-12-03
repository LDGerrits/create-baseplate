import assert from "node:assert/strict";
import { test } from "node:test";
import { section, worldChanges } from "./world-summary.ts";

test("keeps the world's models, in a game and in each place of a multi-place game and its shared world", () => {
	const changes = worldChanges(
		[
			"M\tworld/Workspace/Spinner.rbxm",
			"A\tprojects/lobby/world/Workspace/Door.rbxm",
			"M\tprojects/common/world/ReplicatedStorage/Assets/Rock.rbxm",
			"D\tworld/Workspace/Old.rbxmx",
			"M\tworld/workspace.project.json",
			"M\tsrc/world/Thing.rbxm",
			"A\tassets/model.rbxm",
			"",
		].join("\n"),
	);
	assert.deepEqual(changes, [
		{ status: "M", file: "world/Workspace/Spinner.rbxm" },
		{ status: "A", file: "projects/lobby/world/Workspace/Door.rbxm" },
		{ status: "M", file: "projects/common/world/ReplicatedStorage/Assets/Rock.rbxm" },
		{ status: "D", file: "world/Workspace/Old.rbxmx" },
	]);
});

test("a game without a world file changed has nothing to summarise", () => {
	assert.deepEqual(worldChanges("M\tsrc/app/client/Start.luau\n"), []);
	assert.deepEqual(worldChanges(""), []);
});

test("cuts a long diff and says how much is left", () => {
	const text = Array.from({ length: 305 }, (_, i) => `+ line ${i}`).join("\n");
	const shown = section({ status: "M", file: "world/Workspace/Terrain.rbxm" }, text);
	assert.match(shown, /<code>world\/Workspace\/Terrain\.rbxm<\/code> changed/);
	assert.match(shown, /… 5 more lines/);
	assert.doesNotMatch(shown, /line 304/);
});

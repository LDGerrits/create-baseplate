import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { missingOf, picturesOf, renderArgs, renderFolder } from "./render.ts";

test("renderFolder names the folder after the instance, or the map", () => {
	assert.equal(renderFolder("Workspace.Town"), path.join("build", "render", "Workspace.Town"));
	assert.equal(renderFolder(undefined), path.join("build", "render", "map"));
	assert.equal(renderFolder("Workspace.My Town"), path.join("build", "render", "Workspace.My-Town"));
});

test("renderArgs frames the instance the first time, and reuses the last camera after", () => {
	assert.deepEqual(renderArgs("p.rbxl", "out", "Workspace.Town", undefined), [
		"render",
		"p.rbxl",
		"--views",
		"iso,top",
		"--focus",
		"Workspace.Town",
		"--ids",
		"--json",
		"--out",
		"out",
	]);
	assert.deepEqual(renderArgs("p.rbxl", "out", "Workspace.Town", "out.before"), [
		"render",
		"p.rbxl",
		"--camera-from",
		"out.before",
		"--ids",
		"--json",
		"--out",
		"out",
	]);
});

test("missingOf lists what r-object's JSON says it couldn't load, and nothing from other output", () => {
	const missing = "Workspace.SpawnLocation: rbxasset://textures/SpawnLocation.png not found (its decal is not drawn)";
	assert.deepEqual(missingOf(JSON.stringify({ parts: 2, stats: { missing: [missing] } })), [missing]);
	assert.deepEqual(missingOf(JSON.stringify({ stats: {} })), []);
	assert.deepEqual(missingOf("r-object: error"), []);
});

test("picturesOf leaves out the ids and depth images, which are data, not pictures", () => {
	const files = ["iso.png", "iso.ids.png", "iso.depth.png", "summary.json", "top.png"];
	assert.deepEqual(picturesOf(files), ["iso.png", "top.png"]);
});

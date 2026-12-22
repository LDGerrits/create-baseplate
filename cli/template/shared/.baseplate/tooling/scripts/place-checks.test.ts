import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { spawnSync } from "../lib/spawn.ts";

const SCRIPTS = import.meta.dirname;

function run(command: string, args: string[], cwd: string) {
	const result = spawnSync(command, args, { cwd, encoding: "utf8" });
	return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

function write(root: string, files: Record<string, string>) {
	for (const [file, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
		fs.writeFileSync(path.join(root, file), text);
	}
}

const project = (tree: object) => `${JSON.stringify({ name: "game", tree: { $className: "DataModel", ...tree } })}\n`;

function build(root: string, projectFile = "game.project.json", output = "build/game.rbxl") {
	fs.mkdirSync(path.join(root, "build"), { recursive: true });
	const built = run("rojo", ["build", projectFile, "--output", output], root);
	assert.equal(built.status, 0, built.output);
	return output;
}

const luneScript = (name: string) => path.join(SCRIPTS, name);

function game(files: Record<string, string>, tree: object = {}) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "place-checks-"));
	write(root, {
		"game.project.json": project({
			ReplicatedStorage: {
				$className: "ReplicatedStorage",
				src: { $path: "src" },
				DevPackages: { $path: "DevPackages" },
			},
			Workspace: { $className: "Workspace", $path: "world/Workspace" },
			Lighting: { $className: "Lighting", $attributes: { Rojo_Id: "1" } },
			...tree,
		}),
		"src/Shop.luau": "return {}\n",
		"DevPackages/Jest.luau": "return {}\n",
		"world/Workspace/.gitkeep": "",
		...files,
	});
	return root;
}

test("check-place accepts a Script in a client-visible service", () => {
	const root = game({ "src/Boot.server.luau": 'print("hi")\n' });
	const place = build(root);
	const result = run("lune", ["run", luneScript("check-place"), place], root);
	assert.equal(result.status, 0, result.output);
});

test("the release place fails on a union, and only warns of a SurfaceAppearance", () => {
	const root = game({}, { Workspace: { $className: "Workspace", Union: { $className: "UnionOperation" } } });
	const union = run("lune", ["run", luneScript("release-place"), build(root), "build/release.rbxl"], root);
	assert.equal(union.status, 1, union.output);
	assert.match(union.output, /Workspace\.Union is a UnionOperation.*import it as a MeshPart/);
	assert.equal(fs.existsSync(path.join(root, "build/release.rbxl")), false);

	const art = game({}, { Workspace: { $className: "Workspace", Skin: { $className: "SurfaceAppearance" } } });
	const warned = run("lune", ["run", luneScript("release-place"), build(art), "build/release.rbxl"], art);
	assert.equal(warned.status, 0, warned.output);
	assert.match(warned.output, /! Workspace\.Skin is a SurfaceAppearance/);
});

test("check-world fails on a script file in the world, and on require of an asset ID", () => {
	const root = game({ "world/Workspace/Bad.client.luau": 'local x: number = "nope"\nrequire(123456)\n' });
	const result = run("lune", ["run", luneScript("check-world"), build(root)], root);
	assert.equal(result.status, 1, result.output);
	assert.match(result.output, /world\/Workspace\/Bad\.client\.luau is a script in the world/);
	assert.match(result.output, /Workspace\.Bad requires a Roblox asset by its ID/);
});

test("check-world fails on a script kept inside a model in the world", () => {
	const root = game({
		"model/Door.server.luau": 'print("door")\n',
	});
	write(root, {
		"model/model.project.json": `${JSON.stringify({ name: "Door", tree: { $className: "Model", Open: { $path: "Door.server.luau" } } })}\n`,
	});
	const model = run("rojo", ["build", "model/model.project.json", "--output", "world/Workspace/Door.rbxm"], root);
	assert.equal(model.status, 0, model.output);
	fs.rmSync(path.join(root, "model"), { recursive: true });
	const result = run("lune", ["run", luneScript("check-world"), build(root)], root);
	assert.equal(result.status, 1, result.output);
	assert.match(result.output, /world\/Workspace\/Door\.rbxm holds the script Door\.Open/);
});

test("check-world fails on a script a project file makes in the world", () => {
	const root = game({
		"world/other.project.json": `${JSON.stringify({ name: "other", tree: { $className: "Folder", Evil: { $className: "Script" } } })}\n`,
	});
	const result = run("lune", ["run", luneScript("check-world"), build(root)], root);
	assert.equal(result.status, 1, result.output);
	assert.match(result.output, /world\/other\.project\.json makes a Script in the world/);
});

test("check-world also checks the shared world of a multi-place game, from a place's folder", () => {
	const root = game({ "projects/common/world/ServerStorage/Bad.server.luau": "print(1)\n" });
	const lobby = path.join(root, "projects", "lobby");
	fs.mkdirSync(lobby, { recursive: true });
	const place = path.resolve(root, build(root));
	const result = run("lune", ["run", luneScript("check-world"), place], lobby);
	assert.equal(result.status, 1, result.output);
	assert.match(result.output, /\.\.\/common\/world\/ServerStorage\/Bad\.server\.luau is a script in the world/);
	assert.equal(
		run("lune", ["run", luneScript("check-world"), place], root).status,
		0,
		"a single-place game scans its own world",
	);
});

test("check-world fails on require of an asset ID in the code, but not in the packages", () => {
	const root = game({ "src/Loader.luau": "return require(123456)\n", "DevPackages/Jest.luau": "return require(1)\n" });
	const result = run("lune", ["run", luneScript("check-world"), build(root)], root);
	assert.equal(result.status, 1, result.output);
	assert.match(result.output, /ReplicatedStorage\.src\.Loader requires a Roblox asset by its ID/);
	assert.doesNotMatch(result.output, /DevPackages/);
});

test("check-world passes a game whose world holds no code, and one with no world folder", () => {
	const root = game({
		"src/Mod.luau": 'return require(script.Parent.Shop)\nprint(require(game:GetService("ReplicatedStorage")))\n',
	});
	const place = build(root);
	assert.equal(run("lune", ["run", luneScript("check-world"), place], root).status, 0);
	fs.rmSync(path.join(root, "world"), { recursive: true });
	assert.equal(run("lune", ["run", luneScript("check-world"), place], root).status, 0);
});

test("the release place has no DevPackages, specs, stories or Rojo attributes", () => {
	const root = game({
		"src/Shop.spec.luau": "return {}\n",
		"src/Shop.story.luau": "return {}\n",
		"src/Shop.storybook.luau": "return {}\n",
	});
	const release = run("lune", ["run", luneScript("release-place"), build(root), "build/release.rbxl"], root);
	assert.equal(release.status, 0, release.output);
	const script = path.join(root, "names.luau");
	fs.writeFileSync(
		script,
		`local roblox = require("@lune/roblox")
local game = roblox.deserializePlace(require("@lune/fs").readFile("build/release.rbxl"))
for _, instance in game:GetDescendants() do
	print(instance:GetFullName())
	for attribute in instance:GetAttributes() do
		print(attribute)
	end
end
`,
	);
	const listed = run("lune", ["run", script], root);
	assert.equal(listed.status, 0, listed.output);
	assert.match(listed.output, /ReplicatedStorage\.src\.Shop\n/);
	assert.doesNotMatch(listed.output, /DevPackages|\.spec|\.story|Rojo_/);
});

test("the release place fails on DevPackages it can't leave out", () => {
	const root = game({}, { ServerStorage: { $className: "ServerStorage", DevPackages: { $path: "DevPackages" } } });
	const release = run("lune", ["run", luneScript("release-place"), build(root), "build/release.rbxl"], root);
	assert.equal(release.status, 1, release.output);
	assert.match(release.output, /ServerStorage\.DevPackages ships the test frameworks/);
});

const at = (x: number, y: number, z: number) => ({
	CFrame: {
		CFrame: {
			position: [x, y, z],
			orientation: [
				[1, 0, 0],
				[0, 1, 0],
				[0, 0, 1],
			],
		},
	},
});
const part = (properties: object) => ({ $className: "Part", $properties: { Size: [4, 1, 4], ...properties } });

test("check-world fails on a part or model built twice, a loose part and a part below the kill height", () => {
	const tower = { $className: "Model", Base: part({ Anchored: true, ...at(0, 5, 0) }) };
	const root = game(
		{},
		{
			Workspace: {
				$className: "Workspace",
				TowerA: tower,
				TowerB: tower,
				Floor: part({ Anchored: true, ...at(20, 0, 0) }),
				FloorAgain: part({ Anchored: true, ...at(20, 0, 0) }),
				Crate: part({ ...at(40, 2, 0) }),
				Pit: part({ Anchored: true, ...at(0, -600, 0) }),
			},
		},
	);
	const result = run("lune", ["run", luneScript("check-world"), build(root)], root);
	assert.equal(result.status, 1, result.output);
	assert.match(result.output, /Workspace\.TowerB is a copy of Workspace\.TowerA/);
	assert.match(result.output, /Workspace\.FloorAgain is a copy of Workspace\.Floor/);
	assert.match(result.output, /Workspace\.Crate isn't anchored or joined to an anchored part/);
	assert.match(result.output, /Workspace\.Pit is below Workspace\.FallenPartsDestroyHeight/);
});

test("check-world names ten problems of a kind and counts the others", () => {
	const floors = Object.fromEntries(
		Array.from({ length: 14 }, (_, index) => [`Floor${index}`, part({ Anchored: true, ...at(20, 0, 0) })]),
	);
	const root = game({}, { Workspace: { $className: "Workspace", ...floors, Crate: part({ ...at(40, 2, 0) }) } });
	const result = run("lune", ["run", luneScript("check-world"), build(root)], root);
	assert.equal(result.status, 1, result.output);
	assert.equal(result.output.match(/is a copy of/g)?.length, 10);
	assert.match(result.output, /^… 3 more copies in the same place$/m);
	assert.match(result.output, /Workspace\.Crate isn't anchored/);
});

test("check-world accepts a part welded to an anchored one, a Physics part and a character", () => {
	const root = game(
		{},
		{
			Workspace: {
				$className: "Workspace",
				Door: {
					$className: "Model",
					Frame: part({ Anchored: true, ...at(0, 5, 0) }),
					Panel: part({ ...at(0, 5, 2) }),
					Weld: { $className: "WeldConstraint" },
				},
				Ball: part({ ...at(10, 2, 0) }),
				Npc: { $className: "Model", Humanoid: { $className: "Humanoid" }, Torso: part({ ...at(20, 3, 0) }) },
			},
		},
	);
	const place = build(root);
	// Rojo can't set a reference from a project file, so the weld's parts and the attribute are set here.
	const script = path.join(root, "prepare.luau");
	fs.writeFileSync(
		script,
		`local fs = require("@lune/fs")
local roblox = require("@lune/roblox")
local game = roblox.deserializePlace(fs.readFile("${place}"))
local door = game.Workspace.Door
door.Weld.Part0 = door.Frame
door.Weld.Part1 = door.Panel
game.Workspace.Ball:SetAttribute("Physics", true)
fs.writeFile("${place}", roblox.serializePlace(game))
`,
	);
	const prepared = run("lune", ["run", script], root);
	assert.equal(prepared.status, 0, prepared.output);
	const result = run("lune", ["run", luneScript("check-world"), place], root);
	assert.equal(result.status, 0, result.output);
});

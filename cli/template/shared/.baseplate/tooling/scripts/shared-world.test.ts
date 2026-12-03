// A multi-place game's shared world, offline: game-project.ts joins it to a place's world as
// world.project.json, forge builds Studio's place from that, and Rojo's syncback writes each edit
// into the folder of the node that holds it. A Lune script stands in for Studio.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { gitEnv } from "./world-merge.ts";

const SCRIPTS = import.meta.dirname;

function run(command: string, args: string[], cwd: string) {
	const result = spawnSync(command, args, {
		cwd,
		encoding: "utf8",
		shell: process.platform === "win32",
		env: gitEnv(),
	});
	assert.equal(result.status, 0, `${command} ${args.join(" ")}\n${result.stdout}${result.stderr}`);
	return result.stdout;
}

function write(root: string, files: Record<string, string>) {
	for (const [file, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
		fs.writeFileSync(path.join(root, file), text);
	}
}

const json = (value: unknown) => `${JSON.stringify(value)}\n`;

/** Two places and the shared world, as `create-baseplate --places multi` lays them out. */
function multiPlaceGame() {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "shared-world-"));
	const code = {
		name: "lobby",
		tree: { $className: "DataModel", ServerScriptService: { $className: "ServerScriptService" } },
	};
	write(root, {
		// Rogen's code project: at the root for Luau, in the place's folder for roblox-ts.
		"lobby.project.json": json(code),
		"projects/lobby/default.project.json": json(code),
		"projects/common/world/default.project.json": json({
			name: "shared-world",
			tree: {
				$className: "DataModel",
				MaterialService: { $path: "material-service.project.json" },
				ReplicatedStorage: { $className: "ReplicatedStorage", Assets: { $path: "ReplicatedStorage/Assets" } },
				ServerStorage: { $path: "ServerStorage" },
			},
		}),
		"projects/common/world/material-service.project.json": json({
			name: "material-service",
			tree: { $className: "MaterialService", $path: "MaterialService" },
		}),
		"projects/common/world/MaterialService/.keep": "",
		"projects/common/world/ReplicatedStorage/Assets/Rock/init.meta.json": json({}),
		"projects/common/world/ServerStorage/.keep": "",
		"projects/lobby/world/default.project.json": json({
			name: "world",
			syncbackRules: { ignoreTrees: ["Workspace/Camera"] },
			tree: {
				$className: "DataModel",
				ReplicatedStorage: {
					$className: "ReplicatedStorage",
					Assets: { $className: "Folder", Lobby: { $path: "ReplicatedStorage/Assets/Lobby" } },
				},
				ServerStorage: { Lobby: { $path: "ServerStorage/Lobby" } },
				Workspace: { $path: "Workspace" },
			},
		}),
		"projects/lobby/world/ReplicatedStorage/Assets/Lobby/.keep": "",
		"projects/lobby/world/ServerStorage/Lobby/.keep": "",
		"projects/lobby/world/Workspace/.keep": "",
	});
	return root;
}

const STUDIO = `
local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")
local game = roblox.deserializePlace(fs.readFile(process.args[1]))
local function add(path: string, name: string)
	local parent: any = game
	for part in string.gmatch(path, "[^.]+") do
		parent = parent:FindFirstChild(part)
		assert(parent, "no " .. part .. " in " .. path)
	end
	local part = roblox.Instance.new("Part")
	part.Name = name
	part.Parent = parent
end
add("ReplicatedStorage.Assets.Rock", "SharedRockPart")
add("ReplicatedStorage.Assets", "SharedTree")
add("ReplicatedStorage.Assets.Lobby", "LobbyBench")
add("ServerStorage", "SharedBarrel")
add("ServerStorage.Lobby", "LobbyCrate")
add("MaterialService", "SharedMaterialPart")
add("Workspace", "LobbyWall")
fs.writeFile(process.args[1], roblox.serializePlace(game))
`;

const exists = (root: string, file: string) => fs.existsSync(path.join(root, file));

test("syncback writes an edit to the shared world's folder or the place's, by the node that holds it", () => {
	const root = multiPlaceGame();
	const lobby = path.join(root, "projects", "lobby");
	run("node", [path.join(SCRIPTS, "game-project.ts")], lobby);
	assert.ok(exists(lobby, "world.project.json"));
	fs.mkdirSync(path.join(lobby, "build"));

	// forge builds Studio's place from the combined world and syncs back to it.
	run("rojo", ["build", "world.project.json", "--output", "build/world.rbxl"], lobby);
	fs.writeFileSync(path.join(root, "studio.luau"), STUDIO);
	run("lune", ["run", path.join(root, "studio.luau"), path.join(lobby, "build", "world.rbxl")], root);
	run("rojo", ["syncback", "world.project.json", "--input", "build/world.rbxl", "--non-interactive"], lobby);

	const shared = "projects/common/world";
	assert.ok(exists(root, `${shared}/ReplicatedStorage/Assets/Rock/SharedRockPart.rbxm`));
	assert.ok(exists(root, `${shared}/ReplicatedStorage/Assets/SharedTree.rbxm`));
	assert.ok(exists(root, `${shared}/ServerStorage/SharedBarrel.rbxm`));
	assert.ok(exists(root, `${shared}/MaterialService/SharedMaterialPart.rbxm`));
	assert.ok(exists(root, "projects/lobby/world/ReplicatedStorage/Assets/Lobby/LobbyBench.rbxm"));
	assert.ok(exists(root, "projects/lobby/world/ServerStorage/Lobby/LobbyCrate.rbxm"));
	assert.ok(exists(root, "projects/lobby/world/Workspace/LobbyWall.rbxm"));
	const all = (folder: string) => fs.readdirSync(path.join(root, folder), { recursive: true, encoding: "utf8" });
	assert.deepEqual(
		all(shared).filter((file) => /Lobby/.test(file)),
		[],
		"nothing of the place's went to the shared world",
	);
	assert.deepEqual(
		all("projects/lobby/world").filter((file) => /Shared/.test(file)),
		[],
		"nothing shared went to the place",
	);

	// The place's game holds both, and so does the sourcemap luau-lsp types from.
	run("node", [path.join(SCRIPTS, "game-project.ts")], lobby);
	run("rojo", ["build", "game.project.json", "--output", "build/game.rbxl"], lobby);
	const names = run("rojo", ["sourcemap", "game.project.json", "--include-non-scripts"], lobby);
	for (const name of [
		"Rock",
		"SharedRockPart",
		"SharedTree",
		"SharedBarrel",
		"LobbyBench",
		"LobbyCrate",
		"LobbyWall",
	]) {
		assert.match(names, new RegExp(`"name":\\s*"${name}"`), `${name} is in the place's game`);
	}
});

test("game-project fails, naming the node, when a place and the shared world claim one key", () => {
	const root = multiPlaceGame();
	const lobby = path.join(root, "projects", "lobby");
	fs.mkdirSync(path.join(root, "projects/common/world/ServerStorage/Lobby"));
	const result = spawnSync("node", [path.join(SCRIPTS, "game-project.ts")], { cwd: lobby, encoding: "utf8" });
	assert.notEqual(result.status, 0);
	assert.match(
		result.stderr,
		/ServerStorage\.Lobby is in the place's world and in .*ServerStorage, which the shared world maps/,
	);
});

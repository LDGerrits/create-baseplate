import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
	combineWorlds,
	folderEntries,
	mapPaths,
	mergeTrees,
	pathsIn,
	testProjectOf,
	worldDirs,
} from "./rojo-project.ts";

const project = {
	name: "game",
	globIgnorePaths: ["src/**/*.spec.luau"],
	tree: {
		$className: "DataModel",
		ReplicatedStorage: { $path: "src/shared", Packages: { $path: { optional: "Packages" } } },
		Workspace: { $properties: { Gravity: 100 }, Tags: { $attributes: { list: ["a", "b"] } } },
	},
};

test("pathsIn lists every $path, the optional form's too, in tree order", () => {
	assert.deepEqual(pathsIn(project), ["src/shared", "Packages"]);
});

test("mapPaths moves every $path and globIgnorePaths entry, and leaves the rest as it was", () => {
	assert.deepEqual(
		mapPaths(project, (p) => `world/${p}`),
		{
			name: "game",
			globIgnorePaths: ["world/src/**/*.spec.luau"],
			tree: {
				$className: "DataModel",
				ReplicatedStorage: { $path: "world/src/shared", Packages: { $path: { optional: "world/Packages" } } },
				Workspace: { $properties: { Gravity: 100 }, Tags: { $attributes: { list: ["a", "b"] } } },
			},
		},
	);
});

test("testProjectOf turns loadstring() on in ServerScriptService, keeping its other properties", () => {
	const game = { name: "game", tree: { ServerScriptService: { $path: "src/server", $properties: { A: 1 } } } };
	assert.deepEqual(testProjectOf(game), {
		name: "test",
		tree: { ServerScriptService: { $path: "src/server", $properties: { A: 1, LoadStringEnabled: true } } },
	});
	assert.deepEqual(testProjectOf({ name: "game", tree: {} }), {
		name: "test",
		tree: { ServerScriptService: { $className: "ServerScriptService", $properties: { LoadStringEnabled: true } } },
	});
});

test("mergeTrees gives a node the children of both the code and the world, and the world's properties", () => {
	const code = { Packages: { $path: "Packages" }, StarterPlayerScripts: { $path: "src/client" } };
	const world = { $className: "StarterPlayer", $path: "world/StarterPlayer", Assets: { $path: "world/Assets" } };
	assert.deepEqual(mergeTrees({ $className: "StarterPlayer", ...code }, world, "StarterPlayer"), {
		$className: "StarterPlayer",
		$path: "world/StarterPlayer",
		Packages: { $path: "Packages" },
		StarterPlayerScripts: { $path: "src/client" },
		Assets: { $path: "world/Assets" },
	});
	assert.deepEqual(
		mergeTrees({ Packages: { $path: "Packages" } }, { Assets: { $path: "world/Assets" } }, "ReplicatedStorage"),
		{ Packages: { $path: "Packages" }, Assets: { $path: "world/Assets" } },
	);
});

test("mergeTrees merges a node both name, however deep", () => {
	assert.deepEqual(mergeTrees({ A: { B: { C: { $path: "c" } } } }, { A: { B: { D: { $path: "d" } } } }, "S"), {
		A: { B: { C: { $path: "c" }, D: { $path: "d" } } },
	});
});

test("mergeTrees names the node when both claim a key, or the world adds to a folder of the code's", () => {
	assert.throws(
		() => mergeTrees({ Assets: { $path: "a" } }, { Assets: { $path: "world/a" } }, "ReplicatedStorage"),
		/ReplicatedStorage\.Assets has \$path in both/,
	);
	assert.throws(
		() => mergeTrees({ $properties: { A: 1 } }, { $properties: { B: 2 } }, "SoundService"),
		/SoundService has \$properties in both/,
	);
	assert.throws(
		() => mergeTrees({ $path: "src/shared" }, { Assets: { $path: "world/Assets" } }, "ReplicatedStorage"),
		/ReplicatedStorage is a folder of the code's, so world\/ can't add Assets/,
	);
	assert.throws(
		() => mergeTrees({ $className: "Folder" }, { $className: "Model" }, "ServerStorage"),
		/ServerStorage has \$className in both/,
	);
	assert.doesNotThrow(() => mergeTrees({ $className: "Folder" }, { $className: "Folder" }, "ServerStorage"));
});

const sharedWorld = {
	name: "shared-world",
	syncbackRules: { ignoreProperties: { Instance: ["ScriptGuid"] }, ignoreTrees: ["Workspace/Camera"] },
	tree: {
		$className: "DataModel",
		MaterialService: { $path: "material-service.project.json" },
		ReplicatedStorage: { $className: "ReplicatedStorage", Assets: { $path: "ReplicatedStorage/Assets" } },
		ServerStorage: { $path: "ServerStorage" },
	},
};
const placeWorld = {
	name: "world",
	syncbackRules: {
		ignoreProperties: { Instance: ["ExplorerIconContent"] },
		ignoreTrees: ["Workspace/Camera", "Teams/X"],
	},
	tree: {
		$className: "DataModel",
		Workspace: { $path: "workspace.project.json" },
		ReplicatedStorage: {
			$className: "ReplicatedStorage",
			Assets: { $className: "Folder", Lobby: { $path: "ReplicatedStorage/Assets/Lobby" } },
		},
		ServerStorage: { Lobby: { $path: "ServerStorage/Lobby" } },
	},
};

test("combineWorlds lays the shared world into the place's, each with paths from the place's folder", () => {
	const combined = combineWorlds(sharedWorld, placeWorld, "../common/world", { entries: () => [] });
	assert.deepEqual(combined, {
		name: "world",
		syncbackRules: {
			ignoreProperties: { Instance: ["ExplorerIconContent", "ScriptGuid"] },
			ignoreTrees: ["Workspace/Camera", "Teams/X"],
		},
		tree: {
			$className: "DataModel",
			Workspace: { $path: "world/workspace.project.json" },
			ReplicatedStorage: {
				$className: "ReplicatedStorage",
				Assets: {
					$className: "Folder",
					Lobby: { $path: "world/ReplicatedStorage/Assets/Lobby" },
					$path: "../common/world/ReplicatedStorage/Assets",
				},
			},
			ServerStorage: {
				Lobby: { $path: "world/ServerStorage/Lobby" },
				$path: "../common/world/ServerStorage",
			},
			MaterialService: { $path: "../common/world/material-service.project.json" },
		},
	});
});

test("combineWorlds without a shared world is the place's alone", () => {
	assert.deepEqual(combineWorlds(undefined, placeWorld, "../common/world").tree, {
		$className: "DataModel",
		Workspace: { $path: "world/workspace.project.json" },
		ReplicatedStorage: {
			$className: "ReplicatedStorage",
			Assets: { $className: "Folder", Lobby: { $path: "world/ReplicatedStorage/Assets/Lobby" } },
		},
		ServerStorage: { Lobby: { $path: "world/ServerStorage/Lobby" } },
	});
});

test("combineWorlds fails when both worlds claim a key, naming both", () => {
	const both = {
		...placeWorld,
		tree: { ...placeWorld.tree, MaterialService: { $path: "material-service.project.json" } },
	};
	assert.throws(
		() => combineWorlds(sharedWorld, both, "../common/world"),
		/MaterialService has \$path in both the place's world and the shared world/,
	);
	const asFolder = { ...placeWorld, tree: { ...placeWorld.tree, ServerStorage: { $path: "ServerStorage" } } };
	assert.throws(
		() => combineWorlds(sharedWorld, asFolder, "../common/world"),
		/ServerStorage has \$path in both the place's world and the shared world/,
	);
});

test("mergeTrees fails when a child the place adds is also a file or folder of the shared world's folder", () => {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "rojo-project-"));
	fs.mkdirSync(path.join(folder, "Lobby"));
	fs.writeFileSync(path.join(folder, "Rock.rbxm"), "");
	assert.throws(
		() => mergeTrees({ Lobby: { $path: "x" } }, { $path: folder }, "ServerStorage"),
		/ServerStorage\.Lobby is in the code's and in .*, which world\/ maps ServerStorage to/,
	);
	assert.doesNotThrow(() => mergeTrees({ Chair: { $path: "x" } }, { $path: folder }, "ServerStorage"));
	assert.throws(() => mergeTrees({ Rock: { $path: "x" } }, { $path: folder }, "ServerStorage"), /ServerStorage\.Rock/);
});

test("folderEntries names what a folder holds as Rojo does", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "folder-entries-"));
	try {
		const src = path.join(dir, "src");
		fs.mkdirSync(path.join(src, "area.one"), { recursive: true });
		fs.writeFileSync(path.join(src, "area.one", "Inside.luau"), "return nil");
		for (const file of ["Main.server.luau", "Ui.client.luau", "Game.storybook.luau", "Coins.spec.luau", "Plain.lua"]) {
			fs.writeFileSync(path.join(src, file), "return nil");
		}
		fs.writeFileSync(path.join(src, "Rock.model.json"), '{ "className": "Folder" }');
		fs.writeFileSync(path.join(src, "words.txt"), "hello");
		fs.writeFileSync(path.join(dir, "default.project.json"), '{ "name": "entries", "tree": { "$path": "src" } }');
		const run = spawnSync("rojo", ["sourcemap", "--include-non-scripts"], { cwd: dir, encoding: "utf8" });
		assert.equal(run.status, 0, run.error?.message ?? run.stderr);
		const held = (JSON.parse(run.stdout) as { children: { name: string }[] }).children.map((child) => child.name);
		assert.equal(held.length, 8);
		assert.deepEqual(folderEntries(src).sort(), held.sort());
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("worldDirs adds the shared world to a place of a multi-place game", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "rojo-project-"));
	const lobby = path.join(root, "projects", "lobby");
	fs.mkdirSync(lobby, { recursive: true });
	assert.deepEqual(worldDirs(lobby), [path.join(lobby, "world")]);
	fs.mkdirSync(path.join(root, "projects", "common", "world"), { recursive: true });
	fs.writeFileSync(path.join(root, "projects", "common", "world", "default.project.json"), "{}");
	assert.deepEqual(worldDirs(lobby), [path.join(lobby, "world"), path.join(lobby, "..", "common", "world")]);
	assert.deepEqual(worldDirs(root), [path.join(root, "world")], "a game of one place has no shared world");
});

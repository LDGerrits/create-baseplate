import assert from "node:assert/strict";
import { test } from "node:test";
import { mapPaths, mergeTrees, pathsIn, testProjectOf } from "./rojo-project.ts";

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

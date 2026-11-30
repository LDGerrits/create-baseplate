import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { gameModel, gameSettings, sideOf } from "./game.ts";

/** A game folder holding these files (JSON given as values), with the package.json and mise.toml that make it one. */
function game(files: Record<string, unknown>, body: (root: string) => void) {
	const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "game-model-")));
	try {
		const all: Record<string, unknown> = { "package.json": {}, "mise.toml": "", ...files };
		for (const [file, content] of Object.entries(all)) {
			fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
			fs.writeFileSync(path.join(root, file), typeof content === "string" ? content : JSON.stringify(content));
		}
		body(root);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
}

const packages = { ReplicatedStorage: { Packages: { $path: { optional: "Packages" } } } };

const rogenLuau = {
	"package.json": { baseplate: { language: "luau", addOns: {} } },
	"default.rogen.json": { sourcePaths: ["src"], tree: { $className: "DataModel" } },
	"default.project.json": {
		name: "game",
		tree: {
			$className: "DataModel",
			ReplicatedStorage: {
				...packages.ReplicatedStorage,
				Shared: { $className: "Folder", platform: { loader: { $path: { optional: "src/platform/loader/shared" } } } },
			},
			ServerScriptService: {
				ServerPackages: { $path: { optional: "ServerPackages" } },
				app: { $path: { optional: "src/app/server" } },
			},
			StarterPlayer: {
				$className: "StarterPlayer",
				StarterPlayerScripts: { $className: "StarterPlayerScripts", app: { $path: { optional: "src/app/client" } } },
			},
		},
	},
};

test("sides come from the service a node sits under", () => {
	assert.equal(sideOf(["ServerScriptService", "app"]), "server");
	assert.equal(sideOf(["ServerStorage", "Props"]), "server");
	assert.equal(sideOf(["StarterPlayer", "StarterPlayerScripts", "app"]), "client");
	assert.equal(sideOf(["StarterPlayer", "StarterCharacterScripts"]), "client");
	for (const service of ["StarterGui", "StarterPack", "ReplicatedFirst"])
		assert.equal(sideOf([service, "x"]), "client");
	assert.equal(sideOf(["ReplicatedStorage", "Shared"]), "shared");
	assert.equal(sideOf(["Workspace"]), "shared");
});

test("a Rogen game: Rogen writes the project file, whose mounts have the code's sides and no packages", () => {
	game(rogenLuau, (root) => {
		const model = gameModel(root);
		assert.equal(model.generator, "rogen");
		assert.equal(model.language, "luau");
		assert.equal(model.codeProject, "default.project.json");
		assert.deepEqual(
			model.places.map(({ name, dir, rogenConfig }) => [name, dir, rogenConfig]),
			[[path.basename(root), ".", "default.rogen.json"]],
		);
		assert.deepEqual(
			model.mounts.map(({ path: mounted, side, optional }) => [mounted, side, optional]),
			[
				["src/platform/loader/shared", "shared", true],
				["src/app/server", "server", true],
				["src/app/client", "client", true],
			],
		);
		assert.deepEqual(
			model.packages.map(({ path: mounted }) => mounted),
			["Packages", "ServerPackages"],
		);
		assert.deepEqual(gameSettings(root).generator, "rogen");
	});
});

test("a Rogen config whose project file isn't written yet still names it", () => {
	game({ "default.rogen.json": {} }, (root) => {
		const model = gameModel(root);
		assert.equal(model.generator, "rogen");
		assert.equal(model.codeProject, "default.project.json");
		assert.deepEqual(model.mounts, []);
	});
});

test("a hand-written project file in Rojo's layout has no generator, and its mounts say the same", () => {
	game(
		{
			"wally.toml": "",
			"default.project.json": {
				name: "plain",
				tree: {
					$className: "DataModel",
					ReplicatedStorage: { ...packages.ReplicatedStorage, Shared: { $path: "src/shared" } },
					ServerScriptService: { Server: { $path: "src/server" } },
					StarterPlayer: { StarterPlayerScripts: { Client: { $path: "src/client" } } },
					Workspace: { $className: "Workspace" },
				},
			},
		},
		(root) => {
			const model = gameModel(root);
			assert.equal(model.generator, "none");
			assert.equal(model.language, "luau");
			assert.equal(model.codeProject, "default.project.json");
			assert.deepEqual(
				model.mounts.map(({ path: mounted, side, instance }) => [mounted, side, instance.join("/")]),
				[
					["src/shared", "shared", "ReplicatedStorage/Shared"],
					["src/server", "server", "ServerScriptService/Server"],
					["src/client", "client", "StarterPlayer/StarterPlayerScripts/Client"],
				],
			);
			assert.deepEqual(
				model.mounts.map(({ optional }) => optional),
				[false, false, false],
			);
		},
	);
});

test("a game with no project file has a place and no code project", () => {
	game({}, (root) => {
		const model = gameModel(root);
		assert.equal(model.generator, "none");
		assert.equal(model.codeProject, undefined);
		assert.equal(model.places.length, 1);
	});
});

test("a multi-place Luau game: each place has its config and project file at the root, and common isn't a place", () => {
	const place = (name: string) => ({
		[`${name}.rogen.json`]: {},
		[`${name}.project.json`]: {
			tree: {
				$className: "DataModel",
				ReplicatedStorage: { common: { $path: "projects/common/src/shared" } },
				ServerScriptService: { app: { $path: `projects/${name}/src/app/server` } },
			},
		},
		[`projects/${name}/src/app/server/Main.server.luau`]: "",
	});
	game({ ...place("lobby"), ...place("match"), "projects/common/src/shared/Util.luau": "" }, (root) => {
		const model = gameModel(root);
		assert.equal(model.generator, "rogen");
		assert.deepEqual(
			model.places.map(({ name, dir, rogenConfig, codeProject }) => [name, dir, rogenConfig, codeProject]),
			[
				["lobby", "projects/lobby", "lobby.rogen.json", "lobby.project.json"],
				["match", "projects/match", "match.rogen.json", "match.project.json"],
			],
		);
		assert.deepEqual(
			model.mounts.map(({ place: name, path: mounted, side }) => [name, mounted, side]),
			[
				["lobby", "projects/common/src/shared", "shared"],
				["lobby", "projects/lobby/src/app/server", "server"],
				["match", "projects/common/src/shared", "shared"],
				["match", "projects/match/src/app/server", "server"],
			],
		);
	});
});

const tsconfig = `{
	// compiler options may hold comments
	"compilerOptions": { "rootDir": "src", "outDir": "out" }
}`;

test("a roblox-ts game: compiled folders map back to their source, and scopes are packages", () => {
	game(
		{
			"package.json": { baseplate: { language: "typescript", addOns: {} } },
			"tsconfig.json": tsconfig,
			"default.rogen.json": {},
			"default.project.json": {
				tree: {
					$className: "DataModel",
					ReplicatedStorage: {
						rbxts_include: {
							node_modules: {
								"@rbxts": { $path: "node_modules/@rbxts" },
								"@flamework": { $path: "node_modules/@flamework" },
							},
							$path: { optional: "include" },
						},
					},
					ServerScriptService: { app: { $path: { optional: "out/app/server" } } },
					StarterPlayer: { StarterPlayerScripts: { app: { $path: { optional: "out/app/client" } } } },
				},
			},
		},
		(root) => {
			const model = gameModel(root);
			assert.equal(model.language, "typescript");
			assert.deepEqual(
				model.mounts.map(({ path: mounted, side }) => [mounted, side]),
				[
					["src/app/server", "server"],
					["src/app/client", "client"],
				],
			);
			assert.deepEqual(
				model.packages.map(({ path: mounted }) => mounted),
				["include", "node_modules/@rbxts", "node_modules/@flamework"],
			);
		},
	);
});

test("a multi-place roblox-ts game maps each place's output through its own tsconfig", () => {
	game(
		{
			"package.json": { baseplate: { language: "typescript", addOns: { places: "multi" } } },
			"tsconfig.json": tsconfig,
			"tsconfig.lobby.json": '{ "compilerOptions": { "rootDir": "projects", "outDir": "out/lobby" } }',
			"projects/lobby/default.rogen.json": {},
			"projects/lobby/default.project.json": {
				tree: {
					$className: "DataModel",
					ReplicatedStorage: {
						common: { $path: "../../out/lobby/common/src" },
						rbxts_include: { node_modules: { "@rbxts": { $path: "../../node_modules/@rbxts" } } },
					},
					ServerScriptService: { app: { $path: "../../out/lobby/lobby/src/app/server" } },
				},
			},
			"projects/common/src/.gitkeep": "",
		},
		(root) => {
			const model = gameModel(root);
			assert.equal(model.multiPlace, true);
			assert.deepEqual(
				model.places.map(({ name, codeProject }) => [name, codeProject]),
				[["lobby", "projects/lobby/default.project.json"]],
			);
			assert.deepEqual(
				model.mounts.map(({ path: mounted, side }) => [mounted, side]),
				[
					["projects/common/src", "shared"],
					["projects/lobby/src/app/server", "server"],
				],
			);
			assert.deepEqual(
				model.packages.map(({ path: mounted }) => mounted),
				["node_modules/@rbxts"],
			);
		},
	);
});

test("a hand-written project in a multi-place layout is found by its project file", () => {
	game(
		{
			"projects/lobby/default.project.json": {
				tree: { $className: "DataModel", ServerScriptService: { $path: "src" } },
			},
			"projects/shared/readme.md": "",
		},
		(root) => {
			const model = gameModel(root);
			assert.equal(model.generator, "none");
			assert.deepEqual(
				model.places.map(({ name, codeProject }) => [name, codeProject]),
				[["lobby", "projects/lobby/default.project.json"]],
			);
			assert.deepEqual(
				model.mounts.map(({ path: mounted }) => mounted),
				["projects/lobby/src"],
			);
		},
	);
});

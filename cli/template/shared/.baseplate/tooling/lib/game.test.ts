import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
	gameModel,
	gameRoot,
	gameSettings,
	isStarter,
	mountOfFile,
	readRecord,
	recordIn,
	sideOf,
	sideOfFile,
	wallyPackages,
} from "./game.ts";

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

const starterLuau = {
	".baseplate/project.json": { language: "luau", start: "starter", addOns: {} },
	"default.project.json": {
		name: "game",
		tree: {
			$className: "DataModel",
			ReplicatedStorage: {
				...packages.ReplicatedStorage,
				Shared: { $path: { optional: "src/shared" } },
			},
			ServerScriptService: {
				$path: { optional: "src/server" },
				ServerPackages: { $path: { optional: "ServerPackages" } },
			},
			StarterPlayer: {
				$className: "StarterPlayer",
				StarterPlayerScripts: { $className: "StarterPlayerScripts", $path: { optional: "src/client" } },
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
	assert.equal(sideOf(["ReplicatedStorage", "Client"]), "client");
	assert.equal(sideOf(["ReplicatedStorage", "ClientData"]), "shared");
	assert.equal(sideOf(["ServerStorage", "Client"]), "server");
});

test("a starter's project file: its mounts have the code's sides and no packages", () => {
	game(starterLuau, (root) => {
		const model = gameModel(root);
		assert.equal(model.language, "luau");
		assert.equal(model.codeProject, "default.project.json");
		assert.deepEqual(
			model.places.map(({ name, dir }) => [name, dir]),
			[[path.basename(root), "."]],
		);
		assert.deepEqual(
			model.mounts.map(({ path: mounted, side, optional }) => [mounted, side, optional]),
			[
				["src/shared", "shared", true],
				["src/server", "server", true],
				["src/client", "client", true],
			],
		);
		assert.deepEqual(
			model.packages.map(({ path: mounted }) => mounted),
			["Packages", "ServerPackages"],
		);
	});
});

test("a compiled file mounted by itself is its TypeScript source", () => {
	game(
		{
			".baseplate/project.json": { language: "typescript", start: "starter", addOns: {} },
			"tsconfig.json": '{ "compilerOptions": { "rootDir": "src", "outDir": "out" } }',
			"default.project.json": {
				tree: {
					$className: "DataModel",
					ReplicatedStorage: {
						shop: { $path: { optional: "out/shop/shared/init.luau" } },
						Maths: { $path: { optional: "out/shared/Maths.luau" } },
					},
					ServerScriptService: { runtime: { $path: { optional: "out/server/runtime.server.luau" } } },
					StarterPlayer: { StarterPlayerScripts: { app: { $path: { optional: "out/client/app.luau" } } } },
				},
			},
			"src/shop/shared/index.ts": "",
			"src/shared/Maths.luau": "",
			"src/server/runtime.server.ts": "",
			"src/client/app.tsx": "",
		},
		(root) => {
			const { mounts } = gameModel(root);
			assert.deepEqual(
				mounts.map(({ path: mounted }) => mounted),
				["src/shop/shared/index.ts", "src/shared/Maths.luau", "src/server/runtime.server.ts", "src/client/app.tsx"],
			);
			assert.equal(sideOfFile(mounts, "src/client/app.tsx"), "client");
			assert.deepEqual(mountOfFile(mounts, "src/shop/shared/index.ts")?.instance, ["ReplicatedStorage", "shop"]);
		},
	);
});

test("a hand-written project file's mounts say where the code is", () => {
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
		assert.equal(model.codeProject, undefined);
		assert.equal(model.places.length, 1);
	});
});

test("a multi-place Luau game: each place has its project file, and common isn't a place", () => {
	const place = (name: string) => ({
		[`projects/${name}/default.project.json`]: {
			tree: {
				$className: "DataModel",
				ReplicatedStorage: { Shared: { $path: "../common/src/shared", Place: { $path: "src/shared" } } },
				ServerScriptService: { $path: "../common/src/server", Place: { $path: "src/server" } },
			},
		},
		[`projects/${name}/src/server/Main.server.luau`]: "",
	});
	game({ ...place("lobby"), ...place("match"), "projects/common/src/shared/Util.luau": "" }, (root) => {
		const model = gameModel(root);
		assert.deepEqual(
			model.places.map(({ name, dir, codeProject }) => [name, dir, codeProject]),
			[
				["lobby", "projects/lobby", "projects/lobby/default.project.json"],
				["match", "projects/match", "projects/match/default.project.json"],
			],
		);
		assert.deepEqual(
			model.mounts.map(({ place: name, path: mounted, side }) => [name, mounted, side]),
			[
				["lobby", "projects/common/src/shared", "shared"],
				["lobby", "projects/lobby/src/shared", "shared"],
				["lobby", "projects/common/src/server", "server"],
				["lobby", "projects/lobby/src/server", "server"],
				["match", "projects/common/src/shared", "shared"],
				["match", "projects/match/src/shared", "shared"],
				["match", "projects/common/src/server", "server"],
				["match", "projects/match/src/server", "server"],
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
			".baseplate/project.json": { language: "typescript", start: "starter", addOns: {} },
			"tsconfig.json": tsconfig,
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
			".baseplate/project.json": { language: "typescript", start: "starter", addOns: { places: "multi" } },
			"tsconfig.json": tsconfig,
			"tsconfig.lobby.json": '{ "compilerOptions": { "rootDir": "projects", "outDir": "out/lobby" } }',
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

test("a plain Rojo project: its mounts decide the sides, and what it has decides the rest", () => {
	game(
		{
			"package.json": { name: "plain", dependencies: { "@rbxts/services": "1.0.0" } },
			"default.project.json": {
				tree: {
					$className: "DataModel",
					ReplicatedStorage: { Shared: { $path: "src/shared" } },
					ServerScriptService: { Server: { $path: "src/server" } },
					StarterPlayer: { StarterPlayerScripts: { Client: { $path: "src/client" } } },
				},
			},
			"src/server/Main.server.luau": "",
			"src/shared/Util.luau": "",
			"selene.toml": "",
		},
		(root) => {
			const model = gameModel(root);
			assert.equal(model.starter, true, "a project without a record is the template itself");
		},
	);
	game(
		{
			".baseplate/project.json": { language: "luau", adopted: "tools" },
			"package.json": { name: "plain" },
			"default.project.json": {
				tree: {
					$className: "DataModel",
					ReplicatedStorage: { Shared: { $path: "src/shared" } },
					ServerScriptService: { Server: { $path: "src/server" } },
					StarterPlayer: { StarterPlayerScripts: { Client: { $path: "src/client" } } },
				},
			},
			"src/server/Main.server.luau": "",
			"src/shared/Util.luau": "",
			"selene.toml": "",
		},
		(root) => {
			const model = gameModel(root);
			assert.equal(model.starter, false);
			assert.deepEqual(model.roots, ["src"]);
			assert.deepEqual(model.tests, []);
			assert.deepEqual(model.stack, []);
			assert.deepEqual(model.tools, { stylua: false, selene: true, biome: false, eslint: false, wally: false });
			assert.deepEqual([model.hasSpecs, model.hasStories, model.hasE2E], [false, false, false]);
			assert.equal(model.jest, undefined);
			assert.deepEqual(model.testRoots, [
				["ReplicatedStorage", "Shared"],
				["ServerScriptService"],
				["StarterPlayer", "StarterPlayerScripts"],
			]);
			assert.equal(sideOfFile(model.mounts, "src/server/Main.server.luau"), "server");
			assert.equal(sideOfFile(model.mounts, "src/shared/Util.luau"), "shared");
			assert.equal(sideOfFile(model.mounts, "src/other/Util.luau"), undefined);
			assert.deepEqual(mountOfFile(model.mounts, "src/server/jobs/init.luau")?.instance, [
				"ServerScriptService",
				"Server",
				"jobs",
			]);
			assert.deepEqual(mountOfFile(model.mounts, "src/server/Main.server.luau")?.instance, [
				"ServerScriptService",
				"Server",
				"Main",
			]);
		},
	);
});

test("the stack is read from Wally's packages and npm's dependencies", () => {
	game(
		{
			"wally.toml": '[dependencies]\nRemo = "littensy/remo@=1.5.3"\nProfileStore = "lm-loleris/profilestore@=1.0.3"\n',
			"package.json": { dependencies: { "@flamework/networking": "1.3.2", "@rbxts/lapis": "0.3.8" } },
		},
		(root) => {
			assert.deepEqual(gameModel(root).stack, ["remo", "flamework-networking", "profilestore", "lapis"]);
		},
	);
	game({ "wally.toml": '[dependencies]\nSignal = "sleitnick/signal@=2.0.3"\n' }, (root) => {
		assert.deepEqual(gameModel(root).stack, []);
	});
});

test("a game is a starter when its record says so, or is the template itself", () => {
	assert.equal(isStarter(undefined), true);
	assert.equal(isStarter({ start: "starter" }), true);
	assert.equal(isStarter({ adopted: "tools" }), false);
	assert.equal(isStarter({ start: "empty" }), false);
});

test("an empty project is no starter and has no world in files, whatever else its record says", () => {
	assert.equal(isStarter({ start: "empty", addOns: { places: "multi" } }), false);
	assert.equal(isStarter({ start: "starter", addOns: {} }), true);
	game({ ".baseplate/project.json": { language: "luau", start: "empty" } }, (root) => {
		assert.equal(gameSettings(root).managed, "partial");
		assert.equal(gameModel(root).starter, false);
	});
	game({ ".baseplate/project.json": { language: "luau", start: "starter", addOns: { managed: "full" } } }, (root) => {
		assert.equal(gameSettings(root).managed, "full");
		assert.equal(gameModel(root).starter, true);
	});
});

test("the model says whether the game has Wally packages", () => {
	game({ "wally.toml": "[dependencies]\n" }, (root) => assert.equal(gameModel(root).tools.wally, true));
	game({}, (root) => assert.equal(gameModel(root).tools.wally, false));
});

test("specs, stories, end-to-end tests and Jest are found where the project file puts the code", () => {
	game(
		{
			".baseplate/project.json": { language: "luau", adopted: "tools" },
			"default.project.json": {
				tree: {
					$className: "DataModel",
					ReplicatedStorage: { DevPackages: { $path: "DevPackages" }, Shared: { $path: "lib" } },
					ServerScriptService: { $path: "server" },
				},
			},
			"DevPackages/Jest.lua": "",
			"lib/Shop.luau": "",
			"lib/Shop.spec.luau": "",
			"lib/Shop.engine.spec.luau": "",
			"lib/Shop.story.luau": "",
			"server/Main.server.luau": "",
			"tests/e2e/shop.luau": "",
		},
		(root) => {
			const model = gameModel(root);
			assert.deepEqual(model.roots, ["lib", "server"]);
			assert.deepEqual(model.tests, ["tests"]);
			assert.deepEqual([model.hasSpecs, model.hasStories, model.hasE2E], [true, true, true]);
			assert.deepEqual(model.jest, ["ReplicatedStorage", "DevPackages", "Jest"]);
		},
	);
	game(
		{
			"default.project.json": { tree: { $className: "DataModel", ServerScriptService: { $path: "src" } } },
			"src/Shop.engine.spec.luau": "",
		},
		(root) => {
			assert.equal(gameModel(root).hasSpecs, false, "an engine spec runs in Roblox alone, not in r-engine");
		},
	);
});

test("a script's suffix decides its side ahead of the mount, and a module takes the mount's", () => {
	game(
		{
			"default.project.json": {
				name: "x",
				tree: {
					$className: "DataModel",
					StarterPlayer: { StarterCharacterScripts: { $path: "src/character" } },
					Workspace: { Props: { $path: "src/props" } },
					ReplicatedStorage: { $path: "src/shared" },
				},
			},
		},
		(root) => {
			const model = gameModel(root);
			const side = (file: string) => sideOfFile(model.mounts, file);
			assert.equal(side("src/character/Anim.server.luau"), "server");
			assert.equal(side("src/character/Anim.server.ts"), "server");
			assert.equal(side("src/character/Anim.luau"), "client");
			assert.equal(side("src/props/Door.server.luau"), "server");
			assert.equal(side("src/props/Door.client.tsx"), "client");
			assert.equal(side("src/props/Door.luau"), "shared");
			assert.equal(side("src/shared/Net.client.luau"), "client");
			assert.equal(side("src/shared/Net.luau"), "shared");
		},
	);
});

test("without a project file nothing is known about the code's folders", () => {
	game({ "src/a.ts": "" }, (root) => {
		assert.deepEqual(gameModel(root).roots, []);
	});
});

test("an adopted project keeps its place in Studio, its package manager and compiler, and finds Jest before it is installed", () => {
	const project = { name: "p", tree: { $className: "DataModel", ServerScriptService: { $path: "src" } } };
	game(
		{
			".baseplate/project.json": { adopted: "agents", language: "luau" },
			"default.project.json": project,
			"rokit.toml": "[tools]\n",
			"wally.toml": '[dev-dependencies]\nJest = "jsdotlua/jest@=3.10.0"\n',
			"package-lock.json": "{}",
			"src/a.spec.luau": "",
		},
		(root) => {
			const model = gameModel(root);
			assert.equal(model.adopted, true);
			assert.equal(model.starter, false);
			assert.equal(model.managed, "partial", "only a starter keeps its world in files");
			assert.equal(model.packageManager, "npm");
			assert.equal(model.compiler, "none");
			assert.equal(model.toolManager, "rokit.toml");
			assert.equal(model.hasJest, true);
			assert.equal(model.jest, undefined, "Packages isn't installed here");
			assert.equal(model.jestSpecs, true);
		},
	);
	game(
		{
			".baseplate/project.json": { adopted: "agents" },
			"package.json": { devDependencies: { "roblox-ts": "3.0.0" } },
			"tsconfig.json": "{}",
			"default.project.json": project,
		},
		(root) => {
			const model = gameModel(root);
			assert.equal(model.compiler, "rbxtsc");
			assert.equal(model.packageManager, "pnpm");
			assert.equal(model.hasJest, false);
			assert.equal(model.jestSpecs, false);
		},
	);
	game({ "package.json": { devDependencies: { "@rbxts/jest": "1" } } }, (root) => {
		assert.equal(gameModel(root).hasJest, true);
	});
});

test("a game is the nearest folder with a mise.toml and .baseplate", () => {
	game({ ".baseplate/project.json": { language: "luau" } }, (root) => {
		fs.rmSync(path.join(root, "package.json"));
		fs.mkdirSync(path.join(root, "projects", "lobby"), { recursive: true });
		assert.equal(gameRoot(path.join(root, "projects", "lobby")), root, "from a place's folder");
	});
	game({}, (root) => {
		fs.mkdirSync(path.join(root, "place"));
		assert.equal(
			gameRoot(path.join(root, "place")),
			path.join(root, "place"),
			"a package.json and a mise.toml aren't a game",
		);
	});
});

test("the record is .baseplate/project.json", () => {
	assert.deepEqual(recordIn(JSON.stringify({ language: "luau", rules: { naming: false } })), {
		language: "luau",
		rules: { naming: false },
	});
	assert.equal(recordIn(JSON.stringify({ name: "x", version: "1.0.0" })), undefined, "a text without a language");
	assert.equal(recordIn("{ not json"), undefined);
	game({ ".baseplate/project.json": { language: "luau", start: "empty" }, "package.json": {} }, (root) => {
		assert.equal(readRecord(root)?.start, "empty");
		assert.equal(gameModel(root).starter, false);
		assert.equal(gameModel(root).language, "luau");
	});
	game({}, (root) => {
		assert.equal(readRecord(root), undefined, "the template itself records nothing");
		assert.equal(gameSettings(root).template, true);
	});
});

test("reads the packages a wally.toml lists, whichever quotes its values have", () => {
	const toml = `[dependencies]\nRemo = 'littensy/remo@=1.5.3'\n\n[server-dependencies]\n\n[dev-dependencies]\nJest = "jsdotlua/jest@=3.10.0"\n`;
	assert.deepEqual(wallyPackages(toml), ["Packages/Remo.lua", "DevPackages/Jest.lua"]);
});

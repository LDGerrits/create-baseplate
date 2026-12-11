import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expandHome, parseNameAndPath, slugOf, withSluggedName } from "../src/commands/create/parse-name-and-path.ts";
import { forChoices } from "../src/domain/add-ons/apply.ts";
import { validateAppName } from "../src/domain/game/app-name.ts";
import { create, recordOf, tasksOf, tempDir, test } from "./helpers.ts";

test("refuses a folder that has files", () => {
	const cwd = tempDir();
	fs.mkdirSync(path.join(cwd, "taken"));
	fs.writeFileSync(path.join(cwd, "taken/file.txt"), "");
	const run = create(cwd, "taken", "--no-git");
	assert.equal(run.status, 1);
	assert.equal(JSON.parse(run.stdout).ok, false);
});

test("a refused folder with files names the command that puts the game inside it", () => {
	const cwd = tempDir();
	fs.mkdirSync(path.join(cwd, "games/taken"), { recursive: true });
	fs.writeFileSync(path.join(cwd, "games/taken/file.txt"), "");
	const error = JSON.parse(create(cwd, "games/taken", "--no-git", "--language", "luau").stdout).error as string;
	assert.match(error, /already has files in it \(file\.txt\)/);
	assert.match(error, /run: create-baseplate games\/taken\/taken /);
	assert.match(error, /--no-git --language luau/, "the same flags");
	const run = create(cwd, "games/taken/taken", "--no-git", "--language", "luau");
	assert.equal(JSON.parse(run.stdout).ok, true, run.stdout);
});

test("refuses a name npm wouldn't accept", () => {
	const cwd = tempDir();
	const run = create(cwd, "my-games", "--name", "My Game", "--no-git");
	assert.equal(run.status, 1);
	assert.match(JSON.parse(run.stdout).error, /lowercase/);
	assert.match(
		JSON.parse(create(cwd, "___", "--no-git").stdout).error,
		/can't start with/,
		"nothing to make a name of",
	);
});

test("names and paths", () => {
	assert.equal(parseNameAndPath("games/coin-rush/").name, "coin-rush");
	assert.equal(validateAppName("coin-rush"), undefined);
	assert.notEqual(validateAppName("_private"), undefined);
	assert.equal(withSluggedName("Coin Rush"), "coin-rush");
	assert.equal(withSluggedName("games/Café Déjà!"), path.join("games", "cafe-deja"));
	assert.equal(withSluggedName("."), ".");
	assert.equal(withSluggedName("coin-rush"), "coin-rush");
	assert.equal(slugOf("Coin Rush"), "coin-rush");
	assert.equal(slugOf("___"), "", "nothing to keep");
	assert.equal(expandHome("~/games"), path.join(os.homedir(), "games"));
	assert.equal(expandHome("~games"), "~games");
});

test("makes a name with spaces the folder's name, unless --name names the game", () => {
	const cwd = tempDir();
	const run = create(cwd, "Coin Rush", "--no-git");
	assert.equal(run.status, 0, run.stderr);
	const result = JSON.parse(run.stdout) as { name: string; dir: string };
	assert.equal(result.name, "coin-rush");
	assert.equal(path.basename(result.dir), "coin-rush");
	const named = create(cwd, "My Games/Coin Rush", "--name", "coin-rush", "--no-git");
	assert.equal(named.status, 0, named.stderr);
	assert.equal(path.basename(JSON.parse(named.stdout).dir), "Coin Rush", "--name keeps the folder as typed");
});

test("creates a TypeScript game with its libraries: React, Reflex and Lapis", () => {
	const cwd = tempDir();
	const run = create(cwd, "my-game", "--no-git", "--language", "typescript");
	assert.equal(run.status, 0, run.stderr);
	assert.deepEqual(JSON.parse(run.stdout).addOns, {
		ui: "react",
		places: "single",
		managed: "full",
		state: "reflex",
		data: "lapis",
	});

	const dir = path.join(cwd, "my-game");
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
	const dependencies = JSON.parse(read("package.json")).dependencies as Record<string, string>;
	for (const name of ["@rbxts/reflex", "@rbxts/react-reflex", "@rbxts/lapis"]) {
		assert.ok(dependencies[name] !== undefined, `${name} is a dependency`);
	}
	assert.doesNotMatch(read("mise.toml"), /asphalt/);
	for (const file of [
		"src/shared/player-data/player-data.ts",
		"src/server/player-data/player-data-service.ts",
		"src/client/store.ts",
		"src/server/coins/coins-service.ts",
		"src/client/coins/coins.story.tsx",
		"tests/e2e/coins.luau",
	]) {
		assert.ok(fs.existsSync(path.join(dir, file)), `the starter has ${file}`);
	}
	assert.match(read("src/client/app.tsx"), /<Coins amount=/);
	assert.match(read("src/server/runtime.server.ts"), /Flamework\.addPathsGlob\("src\/server\/\*\*\/\*-service\.ts"\)/);

	const agents = read("AGENTS.md");
	assert.match(agents, /## Player data/);
	assert.match(agents, /## State/);
});

test("creates a Luau game from the Luau template", () => {
	const cwd = tempDir();
	const run = create(cwd, "coin-rush", "--no-git", "--language", "luau", "--managed", "full");
	assert.equal(run.status, 0, run.stderr);
	const result = JSON.parse(run.stdout) as { language: string; addOns: Record<string, string> };
	assert.equal(result.language, "luau");
	assert.deepEqual(result.addOns, {
		ui: "vide",
		places: "single",
		managed: "full",
		state: "charm",
		data: "profilestore",
	});

	const dir = path.join(cwd, "coin-rush");
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
	assert.equal(recordOf(dir).name, "coin-rush");
	assert.equal(recordOf(dir).language, "luau");
	assert.ok(
		!fs.existsSync(path.join(dir, "package.json")),
		"the game's packages are Wally's, so it has no package.json",
	);
	assert.match(read("wally.toml"), /Vide = "centau\/vide@=/);
	assert.ok(fs.existsSync(path.join(dir, "wally.lock")));
	assert.equal(JSON.parse(read("default.project.json")).name, "coin-rush");
	assert.match(read("src/client/Game.storybook.luau"), /name = "coin-rush"/);
	assert.match(read("AGENTS.md"), /^# coin-rush\n\nA Roblox game in Luau/);
	assert.match(read("src/server/playerdata/PlayerData.server.luau"), /CharmSync\.server\.addSignalsToClient/);
	assert.match(read("src/client/App.luau"), /create\("ScreenGui"\)/);
	assert.match(read("src/client/Ui.client.luau"), /Vide\.mount\(App/);
	assert.match(read("src/client/coins/Coins.story.luau"), /CreateVideStory/);
	assert.ok(fs.existsSync(path.join(dir, ".claude/plugins/luau/.claude-plugin/plugin.json")));
	assert.ok(fs.lstatSync(path.join(dir, ".claude/skills")).isSymbolicLink());
	assert.ok(fs.existsSync(path.join(dir, ".gitignore")), ".gitignore restored from _gitignore");
	assert.ok(!fs.existsSync(path.join(dir, "_symlinks.json")));
	for (const typescript of ["eslint.config.ts", "src/server/main.server.ts"]) {
		assert.ok(!fs.existsSync(path.join(dir, typescript)), `${typescript} is the TypeScript template's`);
	}
	assert.match(read("tsconfig.json"), /"files": \[\],\n\t"references": \[\{ "path": ".baseplate\/tooling" \}\]/);
	for (const none of ["tsconfig.node.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"]) {
		assert.ok(!fs.existsSync(path.join(dir, none)), `a Luau game has no ${none}`);
	}
	assert.ok(fs.existsSync(path.join(dir, ".baseplate/tooling/tsconfig.json")));
	for (const generated of ["node_modules", "Packages", "DevPackages", ".luau-lsp", "sourcemap.json"]) {
		assert.ok(!fs.existsSync(path.join(dir, generated)), `${generated} isn't copied`);
	}
});

test("a Luau game has Charm, ProfileStore and the coins example", () => {
	const cwd = tempDir();
	const run = create(cwd, "my-game", "--no-git", "--language", "luau");
	assert.equal(run.status, 0, run.stderr);
	const dir = path.join(cwd, "my-game");
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");

	const wally = read("wally.toml");
	assert.match(wally, /\[dependencies\][^[]*Charm = "littensy\/charm@=/);
	assert.match(wally, /\[server-dependencies\]\nProfileStore = "lm-loleris\/profilestore@=/);
	assert.ok(!fs.existsSync(path.join(dir, "package.json")), "no npm packages for the game");

	for (const file of [
		"src/server/playerdata/PlayerData.server.luau",
		"src/server/playerdata/PlayerDataState.luau",
		"src/shared/playerdata/PlayerData.luau",
		"src/shared/playerdata/PlayerDataNetwork.luau",
		"src/client/playerdata/PlayerData.client.luau",
		"src/server/coins/Coins.server.luau",
		"src/server/coins/CoinsService.luau",
		"src/server/coins/Payout.spec.luau",
		"src/client/coins/Coins.luau",
		"tests/e2e/coins.luau",
	]) {
		assert.ok(fs.existsSync(path.join(dir, file)), file);
	}

	const agents = read("AGENTS.md");
	assert.match(agents, /## Player data/);
	assert.match(agents, /## State/);
});

test("lays out a multi-place Luau game in plain Rojo", async () => {
	const cwd = tempDir();
	const run = create(cwd, "my-game", "--no-git", "--language", "luau", "--places", "multi", "--managed", "full");
	assert.equal(run.status, 0, run.stderr);
	const dir = path.join(cwd, "my-game");
	const exists = (file: string) => fs.existsSync(path.join(dir, file));
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
	for (const place of ["lobby", "game"]) {
		const project = JSON.parse(read(`projects/${place}/default.project.json`));
		assert.equal(project.name, `my-game-${place}`);
		assert.equal(project.tree.ServerScriptService.$path.optional, "../common/src/server");
		assert.equal(project.tree.ServerScriptService.Place.$path.optional, "src/server");
		assert.equal(project.tree.ReplicatedStorage.Shared.$path.optional, "../common/src/shared");
		assert.equal(project.tree.StarterPlayer.StarterPlayerScripts.Place.$path, "src/client");
		assert.ok(exists(`projects/${place}/src/client/Ui.client.luau`));
		assert.ok(exists(`projects/${place}/world/default.project.json`));
	}
	assert.ok(exists("projects/common/src/server/Places.luau"), "the shared code finds places by name");
	assert.ok(exists("projects/common/src/server/Places.spec.luau"));
	assert.ok(exists("projects/game/tests/e2e/.gitkeep"));
	assert.ok(exists("projects/lobby/tests/e2e/.gitkeep"));
	for (const gone of ["src", "world", "tests", "default.project.json"]) assert.ok(!exists(gone), `${gone} moved`);
	assert.ok(exists("wally.toml"), "the packages stay shared at the root");
	assert.match(read("AGENTS.md"), /projects\/common\/src/);
});

test("refuses a language that doesn't exist", () => {
	const cwd = tempDir();
	const run = create(cwd, "my-game", "--no-git", "--language", "python");
	assert.equal(run.status, 1);
	assert.match(JSON.parse(run.stdout).error, /luau, typescript/);
});

test("refuses a library flag: a game has one of each", () => {
	const cwd = tempDir();
	const run = create(cwd, "my-game", "--no-git", "--language", "typescript", "--state", "charm");
	assert.notEqual(run.status, 0);
	assert.ok(!fs.existsSync(path.join(cwd, "my-game")), "creates nothing");
});

test("an add-on's condition fails on a question the language doesn't ask, rather than dropping its text", () => {
	const chosen = { ui: "react", data: "lapis" };
	assert.equal(forChoices("a\nb <!-- when: data=lapis|profilestore -->\nc <!-- when: ui=vide -->", chosen), "a\nb");
	assert.throws(() => forChoices("b <!-- when: dat=lapis -->", chosen), /"dat", which isn't a question/);
});

test("lays out a multi-place game in projects/", () => {
	const cwd = tempDir();
	const run = create(cwd, "my-game", "--no-git", "--language", "typescript", "--places", "multi", "--managed", "full");
	assert.equal(run.status, 0, run.stderr);
	const dir = path.join(cwd, "my-game");
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
	const exists = (file: string) => fs.existsSync(path.join(dir, file));

	for (const gone of ["src", "world", "tests", "default.project.json", "rbx-forge.config.ts", "jest.config.ts"]) {
		assert.ok(!exists(gone), `${gone} moved into the places`);
	}
	assert.ok(exists("projects/common/src/server/player-data/player-data-service.ts"), "add-ons are shared");
	assert.ok(exists("projects/common/src/server/places/places.ts"), "the shared code finds places by name");
	assert.ok(exists("projects/common/src/server/places/places.spec.ts"));
	assert.match(read("tsconfig.json"), /"include": \["projects\/common\/src"\]/);

	for (const place of ["lobby", "game"]) {
		const project = JSON.parse(read(`projects/${place}/default.project.json`));
		assert.equal(project.name, `my-game-${place}`);
		assert.equal(project.tree.ServerScriptService.$path.optional, `../../out/${place}/common/src/server`);
		assert.equal(project.tree.ServerScriptService.Place.$path, `../../out/${place}/${place}/src/server`);
		assert.equal(project.tree.ReplicatedStorage.shared.$path.optional, `../../out/${place}/common/src/shared`);
		assert.equal(
			project.tree.ReplicatedStorage.rbxts_include.node_modules["@rbxts"].$path,
			"../../node_modules/@rbxts",
		);
		assert.match(read(`projects/${place}/src/server/runtime.server.ts`), /Flamework\.ignite\(\);/);
		assert.match(read(`projects/${place}/src/client/runtime.client.tsx`), /Flamework\.ignite\(\);/);
		assert.equal(JSON.parse(read(`projects/${place}/tsconfig.json`)).extends, `../../tsconfig.${place}.json`);
		const tsconfig = JSON.parse(read(`tsconfig.${place}.json`));
		assert.deepEqual(tsconfig.include, ["projects/common/src", `projects/${place}/src`]);
		assert.equal(tsconfig.compilerOptions.outDir, `out/${place}`);
		for (const file of ["world/default.project.json", "jest.config.ts"]) {
			assert.ok(exists(`projects/${place}/${file}`), `${place} has ${file}`);
		}
		assert.match(read(`projects/${place}/jest.config.ts`), new RegExp(`test\\.${place}\\.project\\.json`));
		assert.match(
			read(`projects/${place}/rbx-forge.config.ts`),
			/node \.\.\/\.\.\/\.baseplate\/tooling\/scripts\/game-project\.ts/,
		);
	}
	assert.match(read(".gitignore"), /\/projects\/\*\/build/);
	assert.ok(exists("projects/game/tests/e2e/.gitkeep"));
	assert.ok(exists("projects/lobby/tests/e2e/.gitkeep"));
	assert.equal(JSON.parse(read("tsconfig.game.json")).exclude, undefined);
	assert.deepEqual(JSON.parse(read("tsconfig.lobby.json")).exclude, [
		"projects/common/src/**/*.spec.ts",
		"projects/common/src/**/*.spec.tsx",
	]);
	const agents = read("AGENTS.md");
	assert.match(agents, /## Where code goes\n\nThis game has several places/);
	assert.match(
		agents,
		/`projects\/common\/src\/server\/player-data\/player-data-service\.ts`/,
		"add-on notes name shared paths",
	);
	assert.doesNotMatch(
		agents,
		/(?<!each place's )`(src\/(?!world\.d\.ts`)|world\/Workspace|tests\/e2e\/<feature>)/,
		"no single-place paths left",
	);
	assert.match(read(".agents/skills/edit-world/SKILL.md"), /^# .+\n\n> This game has several places/m);
	assert.match(read("README.md"), /mise run dev lobby/);
	assert.deepEqual(JSON.parse(run.stdout).nextSteps.slice(-1), ["mise run dev lobby"]);
});

test("puts the UI's building blocks in the shared code of a multi-place game", () => {
	const cwd = tempDir();
	const run = create(cwd, "my-game", "--no-git", "--language", "typescript", "--places", "multi");
	assert.equal(run.status, 0, run.stderr);
	assert.ok(fs.existsSync(path.join(cwd, "my-game/projects/common/src/client/ui/layer.tsx")));
	assert.ok(!fs.existsSync(path.join(cwd, "my-game/src")));
});

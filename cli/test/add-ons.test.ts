import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { expandHome, parseNameAndPath, slugOf, withSluggedName } from "../src/commands/create/parse-name-and-path.ts";
import { forChoices } from "../src/domain/add-ons/apply.ts";
import { validateAppName } from "../src/domain/game/app-name.ts";
import { create, recordOf, tasksOf, tempDir } from "./helpers.ts";

async function guardsEdit(dir: string, file: string): Promise<string | undefined> {
	const guard = (await import(pathToFileURL(path.join(dir, ".baseplate/tooling/hooks/guard.ts")).href)) as {
		guardReason: (payload: object, root: string, start: string) => string | undefined;
	};
	return guard.guardReason({ tool_name: "Edit", tool_input: { file_path: file } }, dir, dir);
}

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

test("applies the chosen add-ons", () => {
	const cwd = tempDir();
	const run = create(
		cwd,
		"my-game",
		"--no-git",
		"--layout",
		"rogen",
		"--language",
		"typescript",
		"--state",
		"charm",
		"--data",
		"lapis",
		"--components",
		"jecs",
		"--assets",
		"none",
	);
	assert.equal(run.status, 0, run.stderr);
	assert.deepEqual(JSON.parse(run.stdout).addOns, {
		ui: "react",
		layout: "rogen",
		places: "single",
		managed: "partial",
		state: "charm",
		data: "lapis",
		components: "jecs",
		assets: "none",
	});

	const dir = path.join(cwd, "my-game");
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
	const dependencies = JSON.parse(read("package.json")).dependencies as Record<string, string>;
	for (const name of ["@rbxts/charm", "@rbxts/react-charm", "@rbxts/lapis", "@rbxts/jecs"]) {
		assert.ok(dependencies[name] !== undefined, `${name} is a dependency`);
	}
	assert.ok(fs.existsSync(path.join(dir, "src/game/player-data/server/player-data-service.ts")));
	assert.ok(!fs.existsSync(path.join(dir, "src/features/clicker")), "no example feature");
	for (const file of [
		"src/game/player-data/shared/player-data.ts",
		"src/game/player-data/client/player-data-controller.ts",
		"src/game/purchases/server/purchase-service.ts",
		"tests/e2e/player-data.luau",
	]) {
		assert.ok(fs.existsSync(path.join(dir, file)), `the data add-on writes ${file}`);
	}

	// The entry scripts find the add-ons' services by file name, so their files must be named for it.
	assert.match(read("src/app/server/main.server.ts"), /Flamework\.addPathsGlob\("src\/\*\*\/server\/\*-service\.ts"\)/);
	assert.ok(fs.existsSync(path.join(dir, "src/game/player-data/server/player-data-service.ts")));
	assert.ok(fs.existsSync(path.join(dir, "src/features/coin-pickup/server/coin-pickup-service.ts")));

	const agents = read("AGENTS.md");
	assert.ok(agents.indexOf("## Player data") < agents.indexOf("<!-- rogen -->"), "add-on notes come before Rogen's");
	assert.match(agents, /## State/);
	assert.match(agents, /## Components/);
});

test("takes Reflex and Lapis, and no components library, by default, partially managed, and Asphalt only when Rojo manages the whole place", () => {
	const cwd = tempDir();
	const run = create(cwd, "my-game", "--no-git", "--language", "typescript");
	assert.deepEqual(JSON.parse(run.stdout).addOns, {
		ui: "react",
		layout: "rojo",
		places: "single",
		managed: "partial",
		state: "reflex",
		data: "lapis",
		components: "none",
		assets: "none",
	});
	assert.doesNotMatch(fs.readFileSync(path.join(cwd, "my-game/mise.toml"), "utf8"), /asphalt/);
	assert.ok(fs.existsSync(path.join(cwd, "my-game/src/server/game/player-data")));
	const full = create(cwd, "full", "--no-git", "--language", "typescript", "--managed", "full");
	assert.equal(JSON.parse(full.stdout).addOns.assets, "asphalt");
	assert.match(fs.readFileSync(path.join(cwd, "full/mise.toml"), "utf8"), /asphalt/);
});

test("creates a Luau game from the Luau template", () => {
	const cwd = tempDir();
	const run = create(cwd, "coin-rush", "--no-git", "--layout", "rogen", "--language", "luau", "--managed", "full");
	assert.equal(run.status, 0, run.stderr);
	const result = JSON.parse(run.stdout) as { language: string; addOns: Record<string, string> };
	assert.equal(result.language, "luau");
	assert.deepEqual(result.addOns, {
		ui: "vide",
		layout: "rogen",
		places: "single",
		managed: "full",
		state: "charm",
		data: "profilestore",
		components: "observers",
		assets: "asphalt",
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
	assert.equal(JSON.parse(read("default.rogen.json")).name, "coin-rush");
	assert.match(read("src/app/client/Game.storybook.luau"), /name = "coin-rush"/);
	assert.match(read("AGENTS.md"), /^# coin-rush\n\nA Roblox game in Luau/);
	// The entry scripts start every …Service and …Controller by name.
	assert.match(read("src/app/server/Main.server.luau"), /Loader\.MatchesName\("Service\$"\)/);
	assert.match(read("src/app/client/Start.luau"), /Loader\.MatchesName\("Controller\$"\)/);
	assert.deepEqual(fs.readdirSync(path.join(dir, "src/features")), ["spinner"], "only the components example");
	assert.ok(!fs.existsSync(path.join(dir, "tests/e2e/clicker.luau")), "no example end-to-end test");
	// The UI starts as an empty root and one primitive with its story, in Vide.
	assert.match(read("src/app/client/App.luau"), /create\("ScreenGui"\)/);
	assert.match(read("src/app/client/Start.luau"), /Vide\.mount\(App/);
	assert.match(read("src/platform/ui/client/Button.story.luau"), /CreateVideStory/);
	assert.ok(fs.existsSync(path.join(dir, ".claude/plugins/luau/.claude-plugin/plugin.json")));
	assert.ok(fs.lstatSync(path.join(dir, ".claude/skills")).isSymbolicLink());
	assert.ok(fs.existsSync(path.join(dir, ".gitignore")), ".gitignore restored from _gitignore");
	assert.ok(!fs.existsSync(path.join(dir, "_symlinks.json")));
	for (const typescript of ["eslint.config.ts", "src/app/server/main.server.ts"]) {
		assert.ok(!fs.existsSync(path.join(dir, typescript)), `${typescript} is the TypeScript template's`);
	}
	// Its Node tooling has a tsconfig.json of its own, in .baseplate/tooling.
	for (const none of ["tsconfig.json", "tsconfig.node.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"]) {
		assert.ok(!fs.existsSync(path.join(dir, none)), `a Luau game has no ${none}`);
	}
	assert.ok(fs.existsSync(path.join(dir, ".baseplate/tooling/tsconfig.json")));
	for (const generated of ["node_modules", "Packages", "DevPackages", ".luau-lsp", "sourcemap.json"]) {
		assert.ok(!fs.existsSync(path.join(dir, generated)), `${generated} isn't copied`);
	}
});

test("applies Luau add-ons: Wally packages, files and the services they start", () => {
	const cwd = tempDir();
	const run = create(
		cwd,
		"my-game",
		"--no-git",
		"--layout",
		"rogen",
		"--language",
		"luau",
		"--state",
		"charm",
		"--data",
		"profilestore",
		"--components",
		"jecs",
	);
	assert.equal(run.status, 0, run.stderr);
	const dir = path.join(cwd, "my-game");
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");

	const wally = read("wally.toml");
	assert.match(wally, /\[dependencies\][^[]*Charm = "littensy\/charm@=/);
	assert.match(wally, /\[dependencies\][^[]*Jecs = "ukendio\/jecs@=/);
	assert.match(wally, /\[server-dependencies\]\nProfileStore = "lm-loleris\/profilestore@=/);
	assert.ok(!fs.existsSync(path.join(dir, "package.json")), "no npm packages for the game");

	assert.ok(fs.existsSync(path.join(dir, "src/game/playerdata/server/PlayerDataService.luau")));
	assert.ok(fs.existsSync(path.join(dir, "src/features/spinner/server/SpinnerService.luau")));
	assert.ok(fs.existsSync(path.join(dir, "src/game/playerdata/server/PlayerDataService.spec.luau")));
	assert.ok(fs.existsSync(path.join(dir, "src/game/playerdata/shared/PlayerData.luau")));
	assert.ok(fs.existsSync(path.join(dir, "src/game/playerdata/client/PlayerDataController.luau")));
	assert.ok(fs.existsSync(path.join(dir, "src/game/purchases/server/PurchaseService.luau")));
	assert.ok(fs.existsSync(path.join(dir, "tests/e2e/spinner.luau")));

	const agents = read("AGENTS.md");
	assert.ok(agents.indexOf("## Player data") < agents.indexOf("<!-- rogen -->"), "add-on notes come before Rogen's");
	assert.match(agents, /## State/);
	assert.match(agents, /## Components/);
});

test("swaps Vide for react-lua in a Luau game, with Charm's React binding", () => {
	const cwd = tempDir();
	const run = create(
		cwd,
		"my-game",
		"--no-git",
		"--layout",
		"rogen",
		"--language",
		"luau",
		"--ui",
		"react",
		"--state",
		"charm",
	);
	assert.equal(run.status, 0, run.stderr);
	const dir = path.join(cwd, "my-game");
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
	const wally = read("wally.toml");
	assert.match(wally, /React = "jsdotlua\/react@=/);
	assert.match(wally, /ReactRoblox = "jsdotlua\/react-roblox@=/);
	assert.match(wally, /ReactCharm = "littensy\/react-charm@=/);
	for (const vide of ["Vide =", "VideRipple =", "VideCharm ="]) {
		assert.doesNotMatch(wally, new RegExp(`^${vide}`, "m"), `${vide} is gone`);
	}
	// The starting UI is react-lua's, with nothing of Vide left.
	assert.match(read("src/app/client/App.luau"), /React\.createElement\("ScreenGui"/);
	assert.match(read("src/app/client/Start.luau"), /ReactRoblox\.createRoot/);
	assert.match(read("src/platform/ui/client/Button.story.luau"), /CreateReactStory/);
	for (const file of ["src/app/client/App.luau", "src/app/client/Start.luau", "src/platform/ui/client/Button.luau"]) {
		assert.doesNotMatch(read(file), /Vide/, file);
	}
	const agents = read("AGENTS.md");
	assert.match(agents, /## UI\n\nReact/);
	assert.doesNotMatch(agents, /\bVide\b/, "AGENTS.md names no Vide package");
	assert.doesNotMatch(read(".agents/skills/build-ui/SKILL.md"), /\bVide\b/, "nor the build-ui skill");
	assert.doesNotMatch(read("selene.toml"), /mixed_table/, "Selene keeps its mixed-table lint");
});

test("adds Asphalt's Luau module", async () => {
	const cwd = tempDir();
	const run = create(cwd, "my-game", "--no-git", "--layout", "rogen", "--language", "luau", "--assets", "asphalt");
	assert.equal(run.status, 0, run.stderr);
	const dir = path.join(cwd, "my-game");
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
	const mise = read("mise.toml");
	assert.match(mise, /asphalt/);
	assert.match(tasksOf(dir), /^\[assets\]$/m);
	assert.match(read("asphalt.toml"), /src\/game\/assets\/shared/);
	assert.match((await guardsEdit(dir, "src/game/assets/shared/Assets.luau")) ?? "", /mise run assets/);
});

test("lays out a multi-place Luau game as Rogen prescribes for Luau", async () => {
	const cwd = tempDir();
	const run = create(
		cwd,
		"my-game",
		"--no-git",
		"--language",
		"luau",
		"--places",
		"multi",
		"--managed",
		"full",
		"--assets",
		"asphalt",
		"--data",
		"none",
		"--components",
		"none",
	);
	assert.equal(run.status, 0, run.stderr);
	const dir = path.join(cwd, "my-game");
	const exists = (file: string) => fs.existsSync(path.join(dir, file));
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
	for (const place of ["lobby", "game"]) {
		const config = JSON.parse(read(`${place}.rogen.json`));
		assert.deepEqual(config.sourcePaths, ["projects/common/src", `projects/${place}/src`]);
		assert.ok(exists(`projects/${place}/src/app/server/Main.server.luau`));
		assert.ok(exists(`projects/${place}/world/default.project.json`));
	}
	assert.ok(exists("projects/common/src/platform/loader/shared/Loader.luau"), "the shared code holds the loader");
	assert.ok(exists("projects/common/src/platform/places/server/Places.luau"), "the shared code finds places by name");
	assert.ok(exists("projects/common/src/platform/places/server/Places.spec.luau"));
	assert.ok(!exists("projects/common/src/features"), "no feature to start with");
	assert.ok(exists("projects/game/tests/e2e/.gitkeep"));
	assert.ok(exists("projects/lobby/tests/e2e/.gitkeep"));
	for (const gone of ["src", "world", "tests", "default.rogen.json"]) assert.ok(!exists(gone), `${gone} moved`);
	assert.ok(exists("wally.toml"), "the packages stay shared at the root");
	assert.match(read("asphalt.toml"), /output_path = "projects\/common\/src\/game\/assets\/shared"/);
	assert.match((await guardsEdit(dir, "projects/common/src/game/assets/shared/Assets.luau")) ?? "", /mise run assets/);
	assert.match(read("AGENTS.md"), /projects\/common\/src/);
});

test("refuses a choice the language doesn't have", () => {
	const cwd = tempDir();
	const run = create(cwd, "my-game", "--no-git", "--language", "luau", "--components", "flamework");
	assert.equal(run.status, 1);
	const error = JSON.parse(run.stdout).error as string;
	assert.match(error, /--components flamework isn't a Luau choice/);
	assert.match(error, /jecs, none/);
	assert.ok(!fs.existsSync(path.join(cwd, "my-game")), "creates nothing");
});

test("refuses a language that doesn't exist", () => {
	const cwd = tempDir();
	const run = create(cwd, "my-game", "--no-git", "--language", "python");
	assert.equal(run.status, 1);
	assert.match(JSON.parse(run.stdout).error, /luau, typescript/);
});

test("refuses an add-on choice that doesn't exist", () => {
	const cwd = tempDir();
	const run = create(cwd, "my-game", "--no-git", "--language", "typescript", "--state", "redux");
	assert.equal(run.status, 1);
	assert.match(JSON.parse(run.stdout).error, /reflex, charm, none/);
});

test("swaps React for Vide", () => {
	const cwd = tempDir();
	const run = create(cwd, "my-game", "--no-git", "--layout", "rogen", "--language", "typescript", "--ui", "vide");
	assert.equal(run.status, 0, run.stderr);

	const dir = path.join(cwd, "my-game");
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
	const pkg = JSON.parse(read("package.json")) as Record<string, Record<string, string>>;
	const all = { ...pkg.dependencies, ...pkg.devDependencies };
	assert.ok(all["@rbxts/vide"] !== undefined);
	for (const react of ["@rbxts/react", "@rbxts/react-roblox", "@rbxts/pretty-react-hooks", "eslint-plugin-react-x"]) {
		assert.equal(all[react], undefined, `${react} is gone`);
	}
	assert.match(read("tsconfig.json"), /"jsxFactory": "Vide\.jsx"/);
	assert.doesNotMatch(read("eslint.config.ts"), /react/);
	// The starting UI is Vide's, with nothing of React left.
	assert.match(read("src/app/client/ui-controller.tsx"), /mount\(\(\) => <App \/>/);
	assert.match(read("src/platform/ui/client/button.story.tsx"), /CreateVideStory/);
	for (const file of [
		"src/app/client/app.tsx",
		"src/app/client/ui-controller.tsx",
		"src/platform/ui/client/button.tsx",
	]) {
		assert.doesNotMatch(read(file), /React/, file);
	}
	const buildUi = read(".agents/skills/build-ui/SKILL.md");
	assert.match(buildUi, /CreateVideStory/, "the build-ui skill is Vide's");
	assert.doesNotMatch(buildUi, /\bReact\b|@rbxts\/react/, "the build-ui skill names no React package");

	const agents = read("AGENTS.md");
	assert.match(agents, /and Vide for the UI/);
	assert.match(agents, /## UI\n\nVide/);
	assert.doesNotMatch(agents, /\bReact\b|@rbxts\/react|[Rr]ipple/, "AGENTS.md names no React package");
	assert.doesNotMatch(read("README.md"), /React DevTools/);
});

test("takes Charm, with its Vide binding, by default with Vide", () => {
	const cwd = tempDir();
	const run = create(cwd, "my-game", "--no-git", "--language", "typescript", "--ui", "vide");
	assert.equal(run.status, 0, run.stderr);
	assert.equal(JSON.parse(run.stdout).addOns.state, "charm");
	const dir = path.join(cwd, "my-game");
	const dependencies = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).dependencies;
	assert.ok(dependencies["@rbxts/vide-charm"] !== undefined);
	assert.equal(dependencies["@rbxts/react-charm"], undefined);
	assert.match(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8"), /@rbxts\/vide-charm/);
	assert.match(
		fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8"),
		/`usePlayerData\(\)`.*a source of the latest copy/,
	);
});

test("with player data, the state library starts with the player's copy, and without it, starts empty", () => {
	const cwd = tempDir();
	const layout = ["--no-git", "--language", "typescript", "--layout", "rogen"];
	assert.equal(create(cwd, "reflex", ...layout, "--state", "reflex", "--data", "lapis").status, 0);
	assert.equal(create(cwd, "reflex-alone", ...layout, "--state", "reflex", "--data", "none").status, 0);
	const read = (game: string, file: string) => fs.readFileSync(path.join(cwd, game, file), "utf8");
	const has = (game: string, file: string) => fs.existsSync(path.join(cwd, game, file));

	assert.ok(has("reflex", "src/game/store/client/client-store.ts"));
	assert.ok(has("reflex", "src/game/player-data/client/player-data-slice.ts"));
	assert.match(read("reflex", "src/app/client/ui-controller.tsx"), /<ReflexProvider producer=\{store\}>/);
	assert.match(read("reflex", "AGENTS.md"), /selectPlayerData/);
	assert.doesNotMatch(read("reflex", "AGENTS.md"), /The game starts without the store/);
	assert.doesNotMatch(read("reflex", "AGENTS.md"), /<!-- when:/, "the markers are gone");

	assert.ok(!has("reflex-alone", "src/game/store"));
	assert.doesNotMatch(read("reflex-alone", "src/app/client/ui-controller.tsx"), /ReflexProvider/);
	assert.match(read("reflex-alone", "AGENTS.md"), /The game starts without the store/);
	assert.doesNotMatch(read("reflex-alone", "AGENTS.md"), /selectPlayerData/);

	assert.equal(create(cwd, "charm", ...layout, "--state", "charm", "--data", "profilestore").status, 0);
	assert.equal(create(cwd, "plain", ...layout, "--state", "none", "--data", "lapis").status, 0);
	assert.ok(has("charm", "src/game/player-data/client/player-data-signal-controller.ts"));
	assert.match(read("charm", "AGENTS.md"), /the `playerData` signal/);
	assert.match(read("plain", "AGENTS.md"), /usePlayerData\(\)/, "without a state library, UI reads the same hook");
	assert.doesNotMatch(read("plain", "AGENTS.md"), /playerData` signal|playerData` slice/);
});

test("a game with player data starts with the coin slice, read the same way whatever the state library", () => {
	const cwd = tempDir();
	const layout = ["--no-git", "--language", "typescript", "--layout", "rogen"];
	const read = (game: string, file: string) => fs.readFileSync(path.join(cwd, game, file), "utf8");
	const has = (game: string, file: string) => fs.existsSync(path.join(cwd, game, file));
	const games = {
		reflex: ["--state", "reflex", "--data", "lapis"],
		charm: ["--state", "charm", "--data", "profilestore"],
		vide: ["--ui", "vide", "--state", "charm", "--data", "lapis"],
		plain: ["--state", "none", "--data", "lapis"],
		jecs: ["--components", "jecs", "--data", "lapis"],
		nodata: ["--data", "none"],
	};
	for (const [game, flags] of Object.entries(games))
		assert.equal(create(cwd, game, ...layout, ...flags).status, 0, game);

	for (const game of ["reflex", "charm", "vide", "plain", "jecs"]) {
		for (const file of [
			"src/game/coins/server/coins-service.ts",
			"src/game/coins/shared/coins.ts",
			"src/game/coins/client/coins-hud.tsx",
			"src/game/coins/client/coins-screen.tsx",
			"src/features/coin-pickup/server/coin-pickup-service.ts",
			"src/features/daily-bonus/server/daily-bonus-service.ts",
			"src/features/daily-bonus/client/daily-bonus-screen.tsx",
			"tests/e2e/daily-bonus.luau",
			"src/game/player-data/client/use-player-data.ts",
		]) {
			assert.ok(has(game, file), `${game} has ${file}`);
		}
		assert.match(read(game, "src/app/client/app.tsx"), /<CoinsScreen layoutOrder/, `${game} mounts the HUD`);
		assert.match(read(game, "src/app/client/app.tsx"), /<DailyBonusScreen layoutOrder/, `${game} mounts the bonus`);
		assert.ok(!has(game, "src/features/spinner"), `${game} has no spinner`);
		assert.match(read(game, "AGENTS.md"), /usePlayerData\(\)/);
	}
	assert.match(read("reflex", "src/game/player-data/client/use-player-data.ts"), /useSelector\(selectPlayerData\)/);
	assert.match(read("charm", "src/game/player-data/client/use-player-data.ts"), /@rbxts\/react-charm/);
	assert.match(read("vide", "src/game/player-data/client/use-player-data.ts"), /@rbxts\/vide-charm/);
	assert.match(read("plain", "src/game/player-data/client/use-player-data.ts"), /PlayerDataController/);
	assert.match(read("vide", "src/game/coins/client/coins-hud.tsx"), /@rbxts\/vide/);
	assert.ok(!has("nodata", "src/game/coins"), "no coins without player data");
	assert.ok(!has("nodata", "src/features"), "and no feature");
});

test("an add-on's condition fails on a question the language doesn't ask, rather than dropping its text", () => {
	const chosen = { ui: "react", data: "lapis" };
	assert.equal(forChoices("a\nb <!-- when: data=lapis|profilestore -->\nc <!-- when: ui=vide -->", chosen), "a\nb");
	assert.throws(() => forChoices("b <!-- when: dat=lapis -->", chosen), /"dat", which isn't a question/);
});

test("refuses Reflex with Vide", () => {
	const cwd = tempDir();
	const run = create(cwd, "my-game", "--no-git", "--language", "typescript", "--ui", "vide", "--state", "reflex");
	assert.equal(run.status, 1);
	assert.match(JSON.parse(run.stdout).error, /Reflex.*Vide.*charm/);
	assert.ok(!fs.existsSync(path.join(cwd, "my-game")), "nothing is created");
});

test("lays out a multi-place game in projects/", () => {
	const cwd = tempDir();
	const run = create(
		cwd,
		"my-game",
		"--no-git",
		"--language",
		"typescript",
		"--places",
		"multi",
		"--managed",
		"full",
		"--data",
		"lapis",
	);
	assert.equal(run.status, 0, run.stderr);
	const dir = path.join(cwd, "my-game");
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
	const exists = (file: string) => fs.existsSync(path.join(dir, file));

	for (const gone of ["src", "world", "tests", "default.rogen.json", "rbx-forge.config.ts", "jest.config.ts"]) {
		assert.ok(!exists(gone), `${gone} moved into the places`);
	}
	assert.ok(exists("projects/common/src/game/player-data/server/player-data-service.ts"), "add-ons are shared");
	assert.ok(exists("projects/common/src/platform/places/server/places.ts"), "the shared code finds places by name");
	assert.ok(exists("projects/common/src/platform/places/server/places.spec.ts"));
	assert.match(read("tsconfig.json"), /"include": \["projects\/common\/src"\]/);

	for (const place of ["lobby", "game"]) {
		const rogen = JSON.parse(read(`projects/${place}/default.rogen.json`));
		assert.equal(rogen.name, `my-game-${place}`);
		assert.deepEqual(rogen.sourcePaths, ["../common/src", "src"]);
		assert.equal(rogen.compiledPath, `../../out/${place}`);
		assert.equal(rogen.tree.ReplicatedStorage.rbxts_include.node_modules["@rbxts"].$path, "../../node_modules/@rbxts");
		assert.match(read(`projects/${place}/src/app/server/main.server.ts`), /Flamework\.ignite\(\);/);
		assert.match(read(`projects/${place}/src/app/client/main.client.ts`), /Flamework\.ignite\(\);/);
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
	assert.match(agents, /`projects\/common\/src\/game\/player-data\/server\/`/, "add-on notes name shared paths");
	assert.doesNotMatch(agents, /`(src\/features|world\/Workspace|tests\/e2e\/<feature>)/, "no single-place paths left");
	assert.match(read(".agents/skills/edit-world/SKILL.md"), /^# .+\n\n> This game has several places/m);
	assert.match(read("README.md"), /mise run dev lobby/);
	assert.deepEqual(JSON.parse(run.stdout).nextSteps.slice(-1), ["mise run dev lobby"]);
});

test("puts the rate limiter in the shared code of a multi-place game", () => {
	const cwd = tempDir();
	const run = create(cwd, "my-game", "--no-git", "--language", "typescript", "--places", "multi", "--state", "none");
	assert.equal(run.status, 0, run.stderr);
	assert.ok(fs.existsSync(path.join(cwd, "my-game/projects/common/src/platform/network/server/rate-limit.ts")));
	assert.ok(!fs.existsSync(path.join(cwd, "my-game/src")));
});

test("uploads assets with Asphalt", async () => {
	const cwd = tempDir();
	const run = create(
		cwd,
		"my-game",
		"--no-git",
		"--layout",
		"rogen",
		"--language",
		"typescript",
		"--assets",
		"asphalt",
	);
	assert.equal(run.status, 0, run.stderr);
	const dir = path.join(cwd, "my-game");
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");

	assert.match(read("asphalt.toml"), /\[creator\]\ntype = "user"\nid = 0\n/);
	assert.match(read("asphalt.toml"), /output_path = "src\/game\/assets\/shared"/);
	for (const file of ["src/game/assets/shared/assets.luau", "src/game/assets/shared/assets.d.ts"]) {
		assert.match((await guardsEdit(dir, file)) ?? "", /mise run assets/, file);
	}
	assert.equal(await guardsEdit(dir, "src/game/assets/shared/icons.ts"), undefined);
	assert.ok(fs.existsSync(path.join(dir, "assets")));
	const mise = read("mise.toml");
	assert.match(mise, /\[tools\][^[]*"github:jackTabsCode\/asphalt" = "\d[^"]*"\n/, "the tool joins [tools]");
	assert.match(tasksOf(dir), /\n\[assets\]\n/);
	assert.equal(
		read(".baseplate/tooling/scripts/check.ts").match(/node \.baseplate\/tooling\/scripts\/assets\.ts --check/g)
			?.length,
		1,
	);
	assert.match(read("biome.json"), /src\/game\/assets\/shared\/assets\.d\.ts/, "Biome leaves Asphalt's code alone");
	assert.match(read("eslint.config.ts"), /src\/game\/assets\/shared\/assets\.d\.ts/);
	assert.match(read(".env.example"), /^ASPHALT_API_KEY=$/m);
	assert.match(read(".gitignore"), /^\/\.asphalt-debug$/m);
	assert.match(read("AGENTS.md"), /## Assets/);
});

test("Asphalt writes its code into the shared code of a multi-place game", () => {
	const cwd = tempDir();
	const run = create(
		cwd,
		"my-game",
		"--no-git",
		"--language",
		"typescript",
		"--places",
		"multi",
		"--assets",
		"asphalt",
	);
	assert.equal(run.status, 0, run.stderr);
	const read = (file: string) => fs.readFileSync(path.join(cwd, "my-game", file), "utf8");
	assert.match(read("asphalt.toml"), /output_path = "projects\/common\/src\/game\/assets\/shared"/);
	assert.match(read("AGENTS.md"), /`projects\/common\/src\/game\/assets\/shared\/assets\.luau`/);
});

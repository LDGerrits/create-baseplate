import type { Language } from "../add-ons/language.ts";

const REST = "((?:\\/[\\w<>.@*-]*)*)";
const AREA = "(?<![\\w/.<>-])src\\/(?!(?:server|client|shared)\\/)([\\w<>.-]+)\\/(server|client|shared)(?![\\w-])";

export const PATH_RULES: [RegExp, string][] = [
	[/(?<![\w/.<>-])src\/app\/(server|client|shared)(?![\w-])/g, "src/$1"],
	[/\b(Parent|Shared|ServerScriptService|StarterPlayerScripts)\.app\./g, "$1."],
	[/(GetService\("ServerScriptService"\))\.app\./g, "$1."],
	[new RegExp(`${AREA}${REST}`, "g"), "src/$2/$1$3"],
	[/src\/\*\*\/(server|client)\/\*/g, "src/$1/**/*"],
];

export const LEFTOVERS = [
	new RegExp(AREA),
	/\{server,client,shared\}|\bserver\/, client\/|\bclient\/, server\/|server\/ or client\/|client\/ or shared\//,
	/\bin an? `(?:server|client|shared)\/?` folders?/,
	/\brogen\b/i,
	/\bprojects\/(?:common|<place>)/,
];

export interface TextEdit {
	file: string;
	from: string;
	to: string;
	when?: Record<string, string>;
}

const edit = (file: string, from: string, to: string, when?: Record<string, string>): TextEdit => ({
	file,
	from,
	to,
	...(when === undefined ? {} : { when }),
});

const UPGRADE = ".agents/skills/upgrade/SKILL.md";
const FEATURE = ".agents/skills/add-feature/SKILL.md";
const README = "README.md";
const SYNC = "[Rogen](https://github.com/LDGerrits/rogen) over [Rojo](https://rojo.space)";
const MULTI =
	" In a multi-place game the feature goes in `projects/common/src/` for every place, or in a place's own `src/`.";

const LUAU_LAYOUT: TextEdit[] = [
	edit(
		".agents/skills/build-ui/SKILL.md",
		"`require(script.Parent.Parent.shop.ShopPanel)`",
		"`require(script.Parent.shop.ShopPanel)`",
	),
	edit(".agents/skills/build-ui/SKILL.md", "require(script.Parent.Parent.ui.Rem)", "require(script.Parent.ui.Rem)", {
		ui: "vide",
	}),
	edit(
		"AGENTS.md",
		"require(script.Parent.Parent.currency.CurrencySlice)",
		"require(script.Parent.currency.CurrencySlice)",
		{
			state: "reflex",
			data: "none",
		},
	),
];

const LUAU: TextEdit[] = [
	...LUAU_LAYOUT,
	edit("rbx-forge.config.ts", 'import { gameModel } from "./.baseplate/tooling/lib/game.ts";\n', ""),
	edit(
		"rbx-forge.config.ts",
		'\trojoAlias: gameModel().generator === "rogen" ? "rogen" : "rojo",\n',
		'\trojoAlias: "rojo",\n',
	),
	edit("mise.toml", '\t"{{config_root}}/.baseplate/tooling/packages/rogen/node_modules/.bin",\n', ""),
	edit("AGENTS.md", "Rojo serves it, Rogen places each file in the game, Wally", "Rojo serves it, Wally"),
	edit("AGENTS.md", "`rogen`, `forge`, `ror`,", "`forge`, `ror`,"),
	edit("AGENTS.md", "run them as `mise x -- rogen where <path>`, and", "run them as `mise x -- rojo --help`, and"),
	edit(
		"AGENTS.md",
		"(Rogen, rbx-forge, jest-roblox) are Baseplate's own",
		"(rbx-forge, jest-roblox) are Baseplate's own",
	),
	edit(UPGRADE, "**Rogen, rbx-forge, jest-roblox**", "**rbx-forge, jest-roblox**"),
	edit(
		UPGRADE,
		" Rogen keeps its own block in `AGENTS.md` as it writes it, so `git diff` after the check may show it changed: commit that with the update.",
		"",
	),
	edit(
		".agents/skills/write-tests/SKILL.md",
		"A service's spec, `server/<Name>Service.spec.luau`, requires",
		"A service's spec, `<Name>Service.spec.luau` beside it, requires",
	),
	edit(FEATURE, MULTI, ""),
	edit(
		".vscode/settings.json",
		'"*.rogen.json": "${capture}.project.json, test.${capture}.project.json, game.project.json, test.project.json, sourcemap.json"',
		'"default.project.json": "game.project.json, test.project.json, sourcemap.json"',
	),
	edit(
		FEATURE,
		"gets a folder, lowercase letters and digits since folders are part of a Roblox path, holding its sides:",
		"gets a folder, lowercase letters and digits since folders are part of a Roblox path, in each side that has code for it:",
	),
	edit(
		README,
		"  app/                 startup and wiring: the entry scripts and the UI root\n  ui/                  the UI's building blocks\n                       each feature gets a folder beside these, with server/, client/ and shared/ inside\n",
		"  server/              code that runs on the server: its scripts and services\n  client/              code that runs on the player's device: the UI root, its scripts and controllers\n  shared/              code that runs on both: remotes, types\n  client/ui/           the UI's building blocks\n                       each feature gets a folder in each side, like client/ui/\n",
	),
	edit(README, SYNC, "[Rojo](https://rojo.space)"),
	edit(README, "(Rogen, rbx-forge, jest-roblox)", "(rbx-forge, jest-roblox)"),
];

const TYPESCRIPT: TextEdit[] = [
	edit(
		"rbx-forge.config.ts",
		'\trojoAlias: gameModel().generator === "rogen" ? "rogen" : "rojo",\n',
		'\trojoAlias: "rojo",\n',
	),
	edit("mise.toml", '\t"{{config_root}}/.baseplate/tooling/packages/rogen/node_modules/.bin",\n', ""),
	edit("AGENTS.md", "placed in the game by Rogen, with Flamework", "placed in the game by Rojo, with Flamework"),
	edit("AGENTS.md", "`rogen`, `forge`, `ror`,", "`forge`, `ror`,"),
	edit("AGENTS.md", "run them as `mise x -- rogen where <path>`, and", "run them as `mise x -- rojo --help`, and"),
	edit(UPGRADE, "**Rogen, rbx-forge, jest-roblox**", "**rbx-forge, jest-roblox**"),
	edit(
		UPGRADE,
		" Rogen keeps its own block in `AGENTS.md` as it writes it, so `git diff` after the check may show it changed: commit that with the update.",
		"",
	),
	edit(FEATURE, MULTI, ""),
	edit(
		".vscode/settings.json",
		'"*.rogen.json": "${capture}.project.json, test.${capture}.project.json, game.project.json, test.project.json, sourcemap.json"',
		'"default.project.json": "game.project.json, test.project.json, sourcemap.json"',
	),
	edit(
		FEATURE,
		"gets a folder in kebab-case holding its sides:",
		"gets a folder in kebab-case in each side that has code for it:",
	),
	edit(
		README,
		"  app/                 startup and wiring: the entry scripts and the UI root\n  ui/                  the UI's building blocks\n                       each feature gets a folder beside these, with server/, client/ and shared/ inside\n",
		"  server/              code that runs on the server: the entry script, services\n  client/              code that runs on the player's device: the entry script, the UI root, controllers\n  shared/              code that runs on both: network events, types\n  client/ui/           the UI's building blocks\n                       each feature gets a folder in each side, like client/ui/\n",
	),
	edit(".agents/skills/build-ui/SKILL.md", '"../../daily-reward/client/', '"./daily-reward/', {
		ui: "react",
		state: "none",
	}),
	edit(".agents/skills/build-ui/SKILL.md", '"../../daily-reward/client/', '"./daily-reward/', {
		ui: "react",
		state: "none",
	}),
	edit(".agents/skills/build-ui/SKILL.md", '"../../round/client/round-timer"', '"./round/round-timer"', {
		ui: "react",
	}),
	edit(".agents/skills/build-ui/SKILL.md", '"../../ui/client/layer"', '"./ui/layer"', { ui: "react" }),
	edit(".agents/skills/build-ui/SKILL.md", '"../../ui/client/rem"', '"../ui/rem"', { ui: "react" }),
	edit(".agents/skills/build-ui/SKILL.md", '"../../ui/client/rem"', '"../ui/rem"', { ui: "react", state: "reflex" }),
	edit("AGENTS.md", '"../../round/client/round-slice"', '"./round/round-slice"', { state: "reflex" }),
	edit(README, SYNC, "[Rojo](https://rojo.space)"),
	edit("eslint.config.ts", "**/src/assets/shared/assets.d.ts", "**/src/shared/assets/assets.d.ts", {
		assets: "asphalt",
	}),
	edit("biome.json", "**/src/assets/shared/assets.d.ts", "**/src/shared/assets/assets.d.ts", {
		assets: "asphalt",
	}),
	edit("AGENTS.md", "in `server/` or `client/`, and the", "in `src/server/` or `src/client/`, and the", {
		components: "flamework",
	}),
];

export const textEditsOf = (language: Language): TextEdit[] => (language === "luau" ? LUAU : TYPESCRIPT);

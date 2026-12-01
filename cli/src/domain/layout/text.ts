import type { Language } from "../add-ons/language.ts";

/**
 * What the game's own text says about where code goes, in Rogen's layout, and what it says in Rojo's.
 * The paths are rewritten by rule; what else Rogen's layout or Rogen itself shapes is an exact edit,
 * which fails when the template's text is gone, so a change to the template can't leave it behind.
 */

const REST = "((?:\\/[\\w<>.@*-]*)*)";
const START = "(?<![\\w/.<>-])(?:src\\/)?";

/**
 * A path in Rogen's layout, `src/features/<feature>/server/<file>`, `src/app/client/<file>` or the glob
 * `src/**\/server/*`, as it reads in Rojo's: the side first.
 */
export const PATH_RULES: [RegExp, string][] = [
	[
		new RegExp(`${START}(features|game|platform)\\/([\\w<>.-]+)\\/(server|client|shared)(?![\\w-])${REST}`, "g"),
		"src/$3/$1/$2$4",
	],
	[new RegExp(`${START}app\\/(server|client|shared)(?![\\w-])${REST}`, "g"), "src/$1/app$2"],
	[/src\/\*\*\/(server|client)\/\*/g, "src/$1/**/*"],
];

/** What is left of Rogen's layout in a text: a path of its layers with a side, `features/<feature>/server`, or Rogen itself. */
export const LEFTOVERS = [
	/\b(?:app|features|game|platform)\/(?:[\w<>.-]+\/)?(?:server|client|shared)(?![\w-])/,
	/\{server,client,shared\}|\bserver\/, client\/|\bclient\/, server\/|server\/ or client\/|client\/ or shared\//,
	/\bin an? `(?:server|client|shared)\/?` folders?/,
	/\brogen\b/i,
	/\bprojects\/(?:common|<place>)/,
];

export interface TextEdit {
	file: string;
	from: string;
	to: string;
	/** The add-on choices whose text it edits: it applies only to a game that has them all. */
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

const LUAU: TextEdit[] = [
	edit("rbx-forge.config.ts", 'import { gameModel } from "./.baseplate/tooling/hooks/game.ts";\n', ""),
	edit(
		"rbx-forge.config.ts",
		'\t// Rogen wraps Rojo, where the game has Rogen configs.\n\trojoAlias: gameModel().generator === "rogen" ? "rogen" : "rojo",\n',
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
	edit(
		FEATURE,
		"Create the feature's folder, lowercase letters and digits (`features/dailyreward/`, since folders are part of a Roblox path), with `server/<Name>Service.luau` and, if the client takes part, `client/<Name>Controller.luau`: each a module with a `start` function. The entry scripts start every module named `…Service` in a `server/` folder and `…Controller` in a `client/` folder, so there is nothing to list.",
		"Create the feature's folder, lowercase letters and digits (`dailyreward/`, since folders are part of a Roblox path), in each side that has code for it: `src/server/features/dailyreward/<Name>Service.luau` and, if the client takes part, `src/client/features/dailyreward/<Name>Controller.luau`: each a module with a `start` function. The entry scripts start every module named `…Service` in `src/server/` and `…Controller` in `src/client/`, so there is nothing to list.",
	),
	edit(FEATURE, MULTI, ""),
	edit(
		FEATURE,
		"a `shared/<Name>Network.luau` that both require.",
		"a `<Name>Network.luau` in `src/shared/features/<feature>/` that both require.",
	),
	edit(
		FEATURE,
		"A component in `client/` with a story",
		"A component in `src/client/features/<feature>/` with a story",
	),
	edit("wally.toml", "# Where default.rogen.json mounts", "# Where default.project.json mounts"),
	edit(
		".vscode/settings.json",
		'"*.rogen.json": "${capture}.project.json, test.${capture}.project.json, game.project.json, test.project.json, sourcemap.json"',
		'"default.project.json": "game.project.json, test.project.json, sourcemap.json"',
	),
	edit(
		README,
		"  app/                 entry scripts: start the services and controllers\n  features/            one folder per feature\n  game/                the always-on systems features build on, one folder each\n  platform/            game-agnostic code that would move unchanged to another game\n",
		"  server/              code that runs on the server\n  client/              code that runs on the player's device\n  shared/              code that runs on both\n                       each holds the layers: app/ (entry scripts), features/ (one folder per feature),\n                       game/ (the always-on systems) and platform/ (game-agnostic code)\n",
	),
	edit(README, SYNC, "[Rojo](https://rojo.space)"),
	edit(README, "(Rogen, rbx-forge, jest-roblox)", "(rbx-forge, jest-roblox)"),
	edit(
		"AGENTS.md",
		"(in a `client` folder, so it ships only to players)",
		"(in `src/client/`, so it ships only to players)",
		{ state: "reflex" },
	),
];

const TYPESCRIPT: TextEdit[] = [
	edit(
		"rbx-forge.config.ts",
		'\t// Rogen wraps Rojo, where the game has Rogen configs.\n\trojoAlias: gameModel().generator === "rogen" ? "rogen" : "rojo",\n',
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
	edit(
		FEATURE,
		"Create the feature's folder in kebab-case (`features/daily-reward/`), with `server/<name>-service.ts` holding a `@Service()` class and, if the client takes part, `client/<name>-controller.ts` holding a `@Controller()` class. The entry scripts start every class in files named like that, so there is nothing to import.",
		"Create the feature's folder in kebab-case, in each side that has code for it: `src/server/features/daily-reward/<name>-service.ts` holding a `@Service()` class and, if the client takes part, `src/client/features/daily-reward/<name>-controller.ts` holding a `@Controller()` class. The entry scripts start every class in files named like that, so there is nothing to import.",
	),
	edit(FEATURE, MULTI, ""),
	edit(
		FEATURE,
		"events in a `shared/<name>-network.ts` that both import.",
		"events in a `<name>-network.ts` in `src/shared/features/<feature>/` that both import.",
	),
	edit(
		FEATURE,
		"A component in `client/` with a story",
		"A component in `src/client/features/<feature>/` with a story",
	),
	edit(
		".agents/skills/build-ui/SKILL.md",
		"starts every controller in a `client/` file named `<name>-controller.ts` or `.tsx`.",
		"starts every controller, a file named `<name>-controller.ts` or `.tsx` in `src/client/`.",
		{ ui: "react" },
	),
	edit(
		".agents/skills/build-ui/SKILL.md",
		'import { type DailyRewardController } from "../../features/daily-reward/client/daily-reward-controller";',
		'import { type DailyRewardController } from "../features/daily-reward/daily-reward-controller";',
		{ ui: "react" },
	),
	edit(
		".agents/skills/build-ui/SKILL.md",
		'import { DailyRewardPanel } from "../../features/daily-reward/client/daily-reward-panel";',
		'import { DailyRewardPanel } from "../features/daily-reward/daily-reward-panel";',
		{ ui: "react" },
	),
	edit(
		".agents/skills/build-ui/SKILL.md",
		'import { ErrorBoundary } from "../../platform/ui/client/error-boundary";',
		'import { ErrorBoundary } from "../platform/ui/error-boundary";',
		{ ui: "react" },
	),
	edit(
		".agents/skills/build-ui/SKILL.md",
		'import { useRem } from "../../platform/ui/client/use-rem";',
		'import { useRem } from "../platform/ui/use-rem";',
		{ ui: "react" },
	),
	edit(
		".agents/skills/build-ui/SKILL.md",
		'import { RemProvider } from "../../platform/ui/client/use-rem";',
		'import { RemProvider } from "../platform/ui/use-rem";',
		{ ui: "react" },
	),
	edit(
		".agents/skills/build-ui/SKILL.md",
		'import { theme } from "../../../platform/ui/client/theme";',
		'import { theme } from "../../platform/ui/theme";',
		{ ui: "react" },
	),
	edit(
		".agents/skills/build-ui/SKILL.md",
		'import { useRem } from "../../../platform/ui/client/use-rem";',
		'import { useRem } from "../../platform/ui/use-rem";',
		{ ui: "react" },
	),
	edit(
		".agents/skills/build-ui/SKILL.md",
		'import { followScreen } from "../../platform/ui/client/use-rem";',
		'import { followScreen } from "../platform/ui/use-rem";',
		{ ui: "vide" },
	),
	edit(
		".vscode/settings.json",
		'"*.rogen.json": "${capture}.project.json, test.${capture}.project.json, game.project.json, test.project.json"',
		'"default.project.json": "game.project.json, test.project.json"',
	),
	edit(
		README,
		"  app/                 entry scripts: start Flamework\n  features/            one folder per feature\n  game/                the always-on systems features build on, one folder each\n  platform/            game-agnostic code that would move unchanged to another game\n",
		"  server/              code that runs on the server\n  client/              code that runs on the player's device\n  shared/              code that runs on both\n                       each holds the layers: app/ (entry scripts), features/ (one folder per feature),\n                       game/ (the always-on systems) and platform/ (game-agnostic code)\n",
	),
	edit(README, SYNC, "[Rojo](https://rojo.space)"),
	edit("eslint.config.ts", "**/src/game/assets/shared/assets.d.ts", "**/src/shared/game/assets/assets.d.ts", {
		assets: "asphalt",
	}),
	edit("biome.json", "**/src/game/assets/shared/assets.d.ts", "**/src/shared/game/assets/assets.d.ts", {
		assets: "asphalt",
	}),
	edit(
		"AGENTS.md",
		"(in a `client` folder, so it ships only to players)",
		"(in `src/client/`, so it ships only to players)",
		{ state: "reflex" },
	),
	edit("AGENTS.md", '"../../round/client/round-slice"', '"../round/round-slice"', { state: "reflex" }),
	edit("AGENTS.md", '"../../player-data/client/player-data-slice"', '"../player-data/player-data-slice"', {
		state: "reflex",
		data: "lapis",
	}),
	edit("AGENTS.md", '"../../player-data/client/player-data-slice"', '"../player-data/player-data-slice"', {
		state: "reflex",
		data: "profilestore",
	}),
	edit(".agents/skills/build-ui/SKILL.md", '"../../../platform/ui/client/text"', '"../../platform/ui/text"', {
		state: "reflex",
	}),
	edit("AGENTS.md", "in `server/` or `client/`, and the", "in `src/server/` or `src/client/`, and the", {
		components: "flamework",
	}),
];

/** The edits that Rojo's layout makes to the text of a language's game, once the paths are rewritten. */
export const textEditsOf = (language: Language): TextEdit[] => (language === "luau" ? LUAU : TYPESCRIPT);

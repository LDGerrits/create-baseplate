import type { Language } from "../add-ons/language.ts";

/**
 * What the game's own text says about where code goes, in Rogen's layout, and what it says in Rojo's.
 * The paths are rewritten by rule; what else Rogen's layout or Rogen itself shapes is an exact edit,
 * which fails when the template's text is gone, so a change to the template can't leave it behind.
 */

const REST = "((?:\\/[\\w<>.@*-]*)*)";
const AREA = "(?<![\\w/.<>-])src\\/(?!(?:server|client|shared)\\/)([\\w<>.-]+)\\/(server|client|shared)(?![\\w-])";

/**
 * A path in Rogen's layout, an area's folder holding its sides (`src/ui/client/<file>`), or the glob
 * `src/**\/server/*`, as it reads in Rojo's: the side first (`src/client/ui/<file>`).
 */
export const PATH_RULES: [RegExp, string][] = [
	[new RegExp(`${AREA}${REST}`, "g"), "src/$2/$1$3"],
	[/src\/\*\*\/(server|client)\/\*/g, "src/$1/**/*"],
];

/** What is left of Rogen's layout in a text: an area's folder with a side in it, or Rogen itself. */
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
	/** The add-on choices whose text it edits: it applies only to a game that has them all (`a|b` for either). */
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
	edit("rbx-forge.config.ts", 'import { gameModel } from "./.baseplate/tooling/lib/game.ts";\n', ""),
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
	edit(FEATURE, MULTI, ""),
	edit("wally.toml", "# Where default.rogen.json mounts", "# Where default.project.json mounts"),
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
		"  ui/client/           the UI's building blocks\n                       an area with several files of its own gets a folder like ui/, holding its sides\n",
		"                       an area with several files of its own gets a folder in each side, like client/ui/\n",
	),
	edit(README, SYNC, "[Rojo](https://rojo.space)"),
	edit(README, "(Rogen, rbx-forge, jest-roblox)", "(rbx-forge, jest-roblox)"),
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
		"  ui/client/           the UI's building blocks\n                       an area with several files of its own gets a folder like ui/, holding its sides\n",
		"                       an area with several files of its own gets a folder in each side, like client/ui/\n",
	),
	edit(".agents/skills/build-ui/SKILL.md", '"../daily-reward/client/', '"./daily-reward/', { ui: "react" }),
	edit(".agents/skills/build-ui/SKILL.md", '"../daily-reward/client/', '"./daily-reward/', { ui: "react" }),
	edit(".agents/skills/build-ui/SKILL.md", '"../round/client/round-timer"', '"./round/round-timer"', { ui: "react" }),
	edit(".agents/skills/build-ui/SKILL.md", '"../ui/client/layer"', '"./ui/layer"', { ui: "react" }),
	edit(".agents/skills/build-ui/SKILL.md", '"../../ui/client/rem"', '"../ui/rem"', { ui: "react" }),
	edit(".agents/skills/build-ui/SKILL.md", '"../../ui/client/rem"', '"../ui/rem"', { ui: "react", state: "reflex" }),
	edit("AGENTS.md", '"../round/client/round-slice"', '"./round/round-slice"', { state: "reflex" }),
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

/** The edits that Rojo's layout makes to the text of a language's game, once the paths are rewritten. */
export const textEditsOf = (language: Language): TextEdit[] => (language === "luau" ? LUAU : TYPESCRIPT);

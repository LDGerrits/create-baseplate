// The files another program writes, and what to do instead of editing one.
import { type GameSettings, gameProjectOf, gameRoot, gameSettings, languageOf } from "../lib/game.ts";

export const TYPESCRIPT = languageOf(gameRoot()) === "typescript";

export function generatedFiles(settings: GameSettings): [RegExp, string][] {
	const world = settings.managed === "full";
	const files: [RegExp, string][] = [
		[/^(projects\/[^/]+\/)?build\//, "builds write it: run `mise run build` or `mise run check`"],
		[
			settings.template ? /^\.baseplate\/(?!tooling\/|project\.json$)/ : /^\.baseplate\/(?!project\.json$)/,
			"it is Baseplate's: its tooling, which `mise run upgrade` replaces whole, and its records. To change what the check does, ask the user: the game's settings are in .baseplate/project.json and the game's own tasks in mise.toml, which take precedence over Baseplate's",
		],
		[
			settings.adopted
				? /^baseplate\.(game|test)\.project\.json$/
				: world
					? /^((projects\/[^/]+\/)?(game|test|world)|test\.[^/]+)\.project\.json$/
					: /^((projects\/[^/]+\/)?(game|test)|test\.[^/]+)\.project\.json$/,
			`.baseplate/tooling/scripts/game-project.ts writes it from ${TYPESCRIPT ? (settings.adopted ? "the project's own project file" : "default.project.json") : "the code's project file"}${world ? " and world/" : ""}: run \`mise run check\``,
		],
	];
	if (TYPESCRIPT) {
		files.push(
			[/^(out|include)\//, "the compiler writes it: edit its TypeScript source and run `mise run check`"],
			[/^node_modules\//, "pnpm writes it: `pnpm add <package>`, or a patch with `pnpm patch`"],
		);
		if (world) {
			files.push([
				/(^|\/)world\.d\.ts$/,
				"`mise run generate` writes it from world/: change world/ and run `mise run check`",
			]);
		}
	} else {
		files.push(
			[/^node_modules\//, "the project's package manager writes it from its package.json: run `mise run install`"],
			[
				/^(Packages|ServerPackages|DevPackages)\//,
				"Wally installs it from wally.toml: add or change the package there and run `mise run install`",
			],
			[/^wally\.lock$/, "Wally writes it: change wally.toml and run `mise run install`"],
			[
				/^\.luau-lsp\//,
				".baseplate/tooling/scripts/packages.ts fetches it for the pinned luau-lsp: run `mise run generate`",
			],
			[
				/^(projects\/[^/]+\/)?sourcemap\.json$/,
				`Rojo writes it from ${gameProjectOf(gameRoot())} for luau-lsp: change the code${world ? " or world/" : ""} and run \`mise run generate\``,
			],
		);
	}
	return files;
}

/** Those of the game the hook runs in. */
export const GENERATED = generatedFiles(gameSettings(gameRoot()));

import { defineConfig } from "eslint/config";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import importX from "eslint-plugin-import-x";
import roblox from "eslint-plugin-roblox-ts";
import tseslint from "typescript-eslint";
import { gameModel } from "./.baseplate/tooling/hooks/game.ts";
import { sideRestrictions, sideZones } from "./.baseplate/tooling/scripts/sides.ts";

// Which side code runs on comes from where default.project.json mounts it: the check fails server code
// imported by a client file, and Roblox services a side doesn't have.
const game = gameModel();

export default defineConfig(
	// The game's code only: the tooling and config files are Node's.
	{ ignores: ["**/out/", "**/include/", "**/build/", "node_modules/", "**/*.config.ts", ".agents/", ".baseplate/"] },
	tseslint.configs.recommendedTypeChecked,
	// The plugin types its presets as an open record; `recommended` exists.
	roblox.configs.recommended!,
	{
		languageOptions: {
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname,
			},
		},
		plugins: { "import-x": importX },
		settings: { "import-x/resolver-next": [createTypeScriptImportResolver()] },
		rules: {
			"import-x/no-restricted-paths": ["error", { zones: sideZones(game) }],
			"import-x/no-cycle": "error",
			// roblox-ts keeps JavaScript's rule that `0`, `""` and `NaN` are falsy by adding checks to the Luau,
			// where Luau itself treats them as truthy. Compare numbers and strings explicitly instead.
			"roblox-ts/lua-truthiness": "off",
			"@typescript-eslint/strict-boolean-expressions": [
				"error",
				{ allowString: false, allowNumber: false, allowNullableObject: true, allowNullableBoolean: true },
			],
		},
	},
	...sideRestrictions(game),
);

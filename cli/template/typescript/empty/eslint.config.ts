import { defineConfig } from "eslint/config";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import importX from "eslint-plugin-import-x";
import roblox from "eslint-plugin-roblox-ts";
import tseslint from "typescript-eslint";
import { gameModel } from "./.baseplate/tooling/lib/game.ts";
import { sideRestrictions, sideZones } from "./.baseplate/tooling/lib/sides.ts";

const game = gameModel();

export default defineConfig(
	{ ignores: ["**/out/", "**/include/", "**/build/", "node_modules/", "**/*.config.ts", ".agents/", ".baseplate/"] },
	tseslint.configs.recommendedTypeChecked,
	roblox.configs.recommended!,
	{
		languageOptions: {
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname,
			},
		},
		plugins: { "import-x": importX },
		settings: {
			"import-x/resolver-next": [createTypeScriptImportResolver()],
			// Without it no-cycle follows only .js files.
			"import-x/extensions": [".ts", ".tsx"],
		},
		rules: {
			"import-x/no-restricted-paths": ["error", { zones: sideZones(game) }],
			"import-x/no-cycle": "error",
			"roblox-ts/lua-truthiness": "off",
			"@typescript-eslint/strict-boolean-expressions": [
				"error",
				{ allowString: false, allowNumber: false, allowNullableObject: true, allowNullableBoolean: true },
			],
			// They ask for an Error, which roblox-ts doesn't have: a string is thrown.
			"@typescript-eslint/only-throw-error": "off",
			"@typescript-eslint/prefer-promise-reject-errors": "off",
		},
	},
	...sideRestrictions(game),
);

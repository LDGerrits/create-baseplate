import type { Rule } from "eslint";
import { defineConfig } from "eslint/config";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import importX from "eslint-plugin-import-x";
import jest from "eslint-plugin-jest";
import reactHooks from "eslint-plugin-react-hooks";
import reactX from "eslint-plugin-react-x";
import roblox from "eslint-plugin-roblox-ts";
import tseslint from "typescript-eslint";
import { gameModel } from "./.baseplate/tooling/lib/game.ts";
import { sideRestrictions, sideZones } from "./.baseplate/tooling/lib/sides.ts";

const game = gameModel();
const roots = game.roots.length > 0 ? game.roots : ["src"];

const validExpect = jest.rules["valid-expect"] as unknown as Rule.RuleModule;
const robloxValidExpect: Rule.RuleModule = {
	...validExpect,
	create: (context) => {
		const wrapped: Rule.RuleContext = Object.create(context, {
			report: {
				value: (descriptor: Rule.ReportDescriptor) => {
					const parent = "node" in descriptor ? (descriptor.node as Rule.Node).parent : undefined;
					const chain = parent == null ? "" : context.sourceCode.getText(parent);
					if ("messageId" in descriptor && descriptor.messageId === "modifierUnknown" && /\.never\b/.test(chain))
						return;
					context.report(descriptor);
				},
			},
		});
		return validExpect.create(wrapped);
	},
};

const zones = sideZones(game);

export default defineConfig(
	{
		ignores: [
			"**/out/",
			"**/include/",
			"**/build/",
			"node_modules/",
			"**/*.config.ts",
			".agents/",
			".baseplate/",
			"**/world.d.ts",
		],
	},
	tseslint.configs.strictTypeChecked,
	roblox.configs.recommended!,
	reactHooks.configs.flat["recommended-latest"],
	reactX.configs["recommended-type-checked"],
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
			"react-x": { importSource: "@rbxts/react", version: "17.0.2" },
		},
		rules: {
			"import-x/no-restricted-paths": ["error", { zones }],
			"import-x/no-cycle": "error",
			"import-x/no-self-import": "error",

			"roblox-ts/lua-truthiness": "off",
			"@typescript-eslint/strict-boolean-expressions": [
				"error",
				{ allowString: false, allowNumber: false, allowNullableObject: true, allowNullableBoolean: true },
			],
			"@typescript-eslint/switch-exhaustiveness-check": "error",
			"@typescript-eslint/no-confusing-void-expression": [
				"error",
				{ ignoreArrowShorthand: true, ignoreVoidReturningFunctions: true },
			],
			"@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
			"@typescript-eslint/no-extraneous-class": "off",
			// `for (const _ of $range(1, 3))` repeats something three times.
			"@typescript-eslint/no-unused-vars": ["error", { varsIgnorePattern: "^_$" }],
			// Slow, and only for TypeScript's own enums. Turn it on if the game has any.
			"@typescript-eslint/no-unsafe-enum-assignment": "off",
			"react-x/set-state-in-effect": "off",
			// Flags setters in an Event table, such as Activated, as if they ran during render.
			"react-x/set-state-in-render": "off",
			// Each of these repeats what another rule here says of the same line.
			"react-x/exhaustive-deps": "off",
			"react-x/rules-of-hooks": "off",
			"react-x/no-leaked-conditional-rendering": "off",
			"react-hooks/static-components": "off",
			"react-hooks/use-memo": "off",
			"react-hooks/void-use-memo": "off",
			"no-restricted-globals": [
				"error",
				{ name: "console", message: "There's no console in Roblox: use print, warn or error." },
				{ name: "setTimeout", message: "Use task.delay(seconds, fn); it returns a thread for task.cancel." },
				{ name: "setInterval", message: "Use a loop with task.wait(seconds) in task.spawn, or RunService.Heartbeat." },
				{ name: "clearTimeout", message: "Use task.cancel(thread) on what task.delay returned." },
				{ name: "clearInterval", message: "Stop the loop or disconnect the Heartbeat connection." },
				{ name: "JSON", message: "Use HttpService.JSONEncode and HttpService.JSONDecode." },
				{ name: "fetch", message: "Use HttpService.RequestAsync, on the server." },
				{
					name: "Object",
					message:
						'Object is nil at runtime: import ObjectUtils from "@rbxts/object-utils" (the name Object is reserved).',
				},
				{
					name: "RegExp",
					message: "There are no regular expressions: use string.match, string.gsub and Lua patterns.",
				},
				{ name: "Date", message: "Use DateTime.now(), os.time() or os.clock()." },
				{ name: "window", message: "There's no DOM: the code runs in Roblox." },
				{ name: "document", message: "There's no DOM: the code runs in Roblox." },
				{ name: "process", message: "There's no Node: the code runs in Roblox." },
				{ name: "require", message: "Import with import; roblox-ts compiles it to a require." },
			],
			// By default its message suggests `void`, which no-void refuses.
			"@typescript-eslint/no-floating-promises": ["error", { checkThenables: true, ignoreVoid: false }],
			// They ask for an Error, which roblox-ts doesn't have: a string is thrown.
			"@typescript-eslint/only-throw-error": "off",
			"@typescript-eslint/prefer-promise-reject-errors": "off",
			"@typescript-eslint/no-unnecessary-condition": [
				"error",
				{ allowConstantLoopConditions: "only-allowed-literals" },
			],
			"@typescript-eslint/no-unnecessary-type-parameters": "off",
			"@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
		},
	},
	{
		files: roots.map((root) => `${root}/**/*-network.ts`),
		rules: { "@typescript-eslint/no-empty-object-type": ["error", { allowInterfaces: "always" }] },
	},
	...sideRestrictions(game),
	{
		files: roots.flatMap((root) => [`${root}/**/*.spec.ts`, `${root}/**/*.spec.tsx`]),
		...jest.configs["flat/recommended"],
		plugins: { jest: { ...jest, rules: { ...jest.rules, "valid-expect": robloxValidExpect } } },
		settings: { jest: { globalPackage: "@rbxts/jest-globals", version: 29 } },
		rules: {
			...jest.configs["flat/recommended"].rules,
			"jest/no-disabled-tests": "off",
			"jest/expect-expect": ["error", { assertFunctionNames: ["expect", "expect*"] }],
		},
	},
);

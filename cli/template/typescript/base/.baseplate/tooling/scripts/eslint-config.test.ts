import assert from "node:assert/strict";
import { test } from "node:test";
import config from "../../../eslint.config.ts";
import { type Config, looksInside } from "../hooks/eslint-server.ts";

test("one rule reports a truthiness mistake: roblox-ts/lua-truthiness, which tells agents to turn itself off, is off", () => {
	const rules = Object.assign({}, ...config.map((block) => block.rules ?? {})) as Record<string, unknown>;
	assert.equal(rules["roblox-ts/lua-truthiness"], "off");
	assert.ok(Array.isArray(rules["@typescript-eslint/strict-boolean-expressions"]));
});

test("jest accepts roblox-ts's `.never` and still reports an unknown modifier", async () => {
	const { ESLint } = await import("eslint");
	const eslint = new ESLint({
		overrideConfigFile: true,
		overrideConfig: config.filter((block) => block.plugins?.jest).map((block) => ({ ...block, files: ["**/*.ts"] })),
	});
	const [result] = await eslint.lintText(
		'import { expect } from "@rbxts/jest-globals";\nexpect(1).never.toBe(2);\nexpect(1).sometimes.toBe(2);\n',
		{ filePath: "src/features/a/a.spec.ts" },
	);
	const lines = result?.messages
		.filter((message) => message.ruleId === "jest/valid-expect")
		.map((message) => message.line);
	assert.deepEqual(lines, [3]);
});

test("a rule the check skips when only what a file imports changed asks for no types", async () => {
	const { ESLint } = await import("eslint");
	const spec = "src/shared/a.spec.ts";
	const its = (await new ESLint().calculateConfigForFile(spec)) as Config;
	const on = Object.keys(its.rules ?? {}).filter((rule) => its.rules?.[rule]?.[0] !== 0);
	const typed = on.filter((rule) => !looksInside(rule, its));
	assert.ok(["roblox-ts/size-method", "import-x/no-cycle"].every((rule) => typed.includes(rule)));
	assert.ok(["roblox-ts/no-null", "jest/valid-expect", "no-var"].every((rule) => !typed.includes(rule)));
	const eslint = new ESLint({
		overrideConfig: {
			languageOptions: { parserOptions: { projectService: false } },
			rules: Object.fromEntries(typed.map((rule) => [rule, "off" as const])),
		},
	});
	// A rule throws as it starts when it wants types that aren't there.
	const [result] = await eslint.lintText("export const a = null;\n", { filePath: spec });
	assert.deepEqual(
		result?.messages.map(({ ruleId }) => ruleId),
		["roblox-ts/no-null"],
	);
});

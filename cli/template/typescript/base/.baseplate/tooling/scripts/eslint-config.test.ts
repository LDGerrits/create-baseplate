import assert from "node:assert/strict";
import { test } from "node:test";
import config from "../../../eslint.config.ts";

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

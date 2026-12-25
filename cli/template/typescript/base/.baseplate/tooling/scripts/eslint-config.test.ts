import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import config from "../../../eslint.config.ts";

test("one rule reports a truthiness mistake: roblox-ts/lua-truthiness, which tells agents to turn itself off, is off", () => {
	const rules = Object.assign({}, ...config.map((block) => block.rules ?? {})) as Record<string, unknown>;
	assert.equal(rules["roblox-ts/lua-truthiness"], "off");
	assert.ok(Array.isArray(rules["@typescript-eslint/strict-boolean-expressions"]));
});

test("two files that import each other are reported", async () => {
	const { ESLint } = await import("eslint");
	const parser = config.find((block) => block.languageOptions?.parser)?.languageOptions?.parser;
	const cwd = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "cycle-")));
	try {
		fs.writeFileSync(path.join(cwd, "a.ts"), 'import { b } from "./b";\nexport const a = () => b;\n');
		fs.writeFileSync(path.join(cwd, "b.ts"), 'import { a } from "./a";\nexport const b = () => a;\n');
		fs.writeFileSync(path.join(cwd, "c.ts"), 'import { a } from "./a";\nexport const c = a;\n');
		const eslint = new ESLint({
			cwd,
			overrideConfigFile: true,
			overrideConfig: config
				.filter((block) => block.plugins?.["import-x"])
				.map(({ plugins, settings, rules }) => ({
					files: ["**/*.ts"],
					languageOptions: { parser },
					plugins,
					settings,
					rules: { "import-x/no-cycle": rules?.["import-x/no-cycle"] },
				})),
		});
		const results = await eslint.lintFiles(["*.ts"]);
		assert.deepEqual(
			results.map(({ filePath, messages }) => [path.basename(filePath), messages.map((message) => message.ruleId)]),
			[
				["a.ts", ["import-x/no-cycle"]],
				["b.ts", ["import-x/no-cycle"]],
				["c.ts", []],
			],
		);
	} finally {
		fs.rmSync(cwd, { recursive: true, force: true });
	}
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

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { spawnSync } from "../lib/spawn.ts";

const GAME = path.join(import.meta.dirname, "../../..");

/** Inside a commit hook, git's variables point at the outer repository. */
const withoutGit = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));

const CONFIG = `import tseslint from "typescript-eslint";
import fs from "node:fs";
// A rule of the game's own, which reads a file that the one it lints doesn't import.
const noted = { create: (context) => ({
	Program: (node) => {
		if (fs.readFileSync("src/list.ts", "utf8").includes(context.filename.split("/").pop().split("\\\\").pop()))
			context.report({ node, message: "is on the list" });
	},
}) };
export default [{
	files: ["**/*.ts"],
	linterOptions: { reportUnusedDisableDirectives: "error" },
	languageOptions: { parser: tseslint.parser, parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
	plugins: { "@typescript-eslint": tseslint.plugin, game: { rules: { noted } } },
	rules: { "@typescript-eslint/no-unnecessary-condition": "error", "game/noted": "error" },
}];
`;

test("the check's lint looks at what can have changed, and finds what a change does to a file nobody touched", () => {
	const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "lint-changed-")));
	const write = (file: string, text: string) => {
		fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
		fs.writeFileSync(path.join(root, file), text);
	};
	const looked = path.join(root, "..", `${path.basename(root)}.txt`);
	const lint = (all = false) => {
		fs.rmSync(looked, { force: true });
		const env = {
			...withoutGit,
			CI: "",
			BASEPLATE_CHECK_ALL: all ? "1" : "",
			BASEPLATE_ESLINT_SERVER: "0",
			BASEPLATE_LOOKED: looked,
		};
		const run = spawnSync(process.execPath, [path.join(import.meta.dirname, "lint.ts")], {
			cwd: root,
			encoding: "utf8",
			env,
		});
		assert.equal(run.stderr, "");
		const note = fs.existsSync(looked) ? fs.readFileSync(looked, "utf8").trim() : "all";
		return {
			problems: run.stdout
				.replaceAll("\\", "/")
				.split("\n")
				.filter((line) => line.startsWith("src")),
			note,
		};
	};
	try {
		write("package.json", '{ "type": "module" }');
		write(".gitignore", "node_modules");
		write("tsconfig.json", '{ "compilerOptions": { "strict": true }, "include": ["src"] }');
		write("eslint.config.js", CONFIG);
		write("src/coins.ts", "export const coins = (): number | undefined => undefined;\n");
		write("src/purse.ts", 'export { coins } from "./coins";\n');
		write("src/shop.ts", 'import { coins } from "./purse";\nexport const some = coins() ?? 0;\n');
		write("src/list.ts", "export const list = 1;\n");
		write("src/quiet.ts", "/* eslint-disable game/noted */\nexport const quiet = 1;\n");
		fs.symlinkSync(path.join(GAME, "node_modules"), path.join(root, "node_modules"), "junction");
		assert.equal(spawnSync("git", ["init", "-q"], { cwd: root, env: withoutGit }).status, 0);

		assert.equal(lint().problems.length, 1, "the comment in quiet.ts does nothing");
		write("src/list.ts", "export const list = 'quiet.ts';\n");
		assert.deepEqual(lint(), { problems: [], note: "lint 2 of 5 files" });
		assert.deepEqual(lint(), { problems: [], note: "lint 0 of 5 files" });
		assert.deepEqual(lint(true), { problems: [], note: "all" });

		write("src/coins.ts", "export const coins = (): number => 1;\n");
		const { problems, note } = lint();
		assert.equal(problems.length, 1);
		assert.match(problems[0] ?? "", /^src\/shop\.ts:2 .*no-unnecessary-condition$/);
		assert.equal(note, "lint 4 of 5 files");
		assert.deepEqual(lint().problems, problems, "a file with a problem is looked at until it has none");
		assert.deepEqual(lint(true).problems, problems);

		write("src/coins.ts", "export const coins = (): number | undefined => undefined;\n");
		write("src/list.ts", "export const list = 'quiet.ts shop.ts';\n");
		assert.match(lint().problems.join(), /^src\/shop\.ts:1 .*game\/noted$/);

		// The comment covers nothing now, which only a look at everything in the file tells.
		write("src/list.ts", "export const list = 1;\n");
		assert.match(lint().problems.join(), /^src\/quiet\.ts:1 .*Unused eslint-disable/);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
		fs.rmSync(looked, { force: true });
	}
});

test("a folder above the game with .d. in its name hides no unused name", () => {
	const above = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "a.d.smith-")));
	const root = path.join(above, "game");
	try {
		fs.mkdirSync(path.join(root, "src"), { recursive: true });
		fs.symlinkSync(path.join(GAME, "node_modules"), path.join(root, "node_modules"), "junction");
		fs.writeFileSync(path.join(root, "package.json"), '{ "type": "module" }');
		fs.writeFileSync(path.join(root, "tsconfig.json"), '{ "include": ["src"] }');
		fs.writeFileSync(
			path.join(root, "eslint.config.js"),
			`import tseslint from "typescript-eslint";
export default [{
	files: ["**/*.ts"],
	languageOptions: { parser: tseslint.parser },
	plugins: { "@typescript-eslint": tseslint.plugin },
	rules: { "@typescript-eslint/no-unused-vars": "error" },
}];
`,
		);
		fs.writeFileSync(path.join(root, "src/coins.ts"), "const coins = 1;\nexport const shop = 2;\n");
		fs.writeFileSync(path.join(root, "src/types.d.ts"), "declare const coins: number;\n");
		const { stdout, stderr } = spawnSync(process.execPath, [path.join(import.meta.dirname, "lint.ts")], {
			cwd: root,
			encoding: "utf8",
			env: { ...withoutGit, BASEPLATE_ESLINT_SERVER: "0" },
		});
		assert.equal(stderr, "");
		assert.match(stdout.replaceAll("\\", "/"), /^src\/coins\.ts:1 .*no-unused-vars\n\n✖ 1 problem\n$/);
	} finally {
		fs.rmSync(above, { recursive: true, force: true });
	}
});

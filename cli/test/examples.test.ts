import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { examplesMissing, pathsMisplaced } from "../../scripts/corpus.ts";
import { tempDir, test } from "./helpers.ts";

const game = (files: Record<string, string>) => {
	const dir = tempDir();
	for (const [file, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
		fs.writeFileSync(path.join(dir, file), text);
	}
	return dir;
};

const example = (code: string) => `Some prose.\n\n\`\`\`luau\n${code}\`\`\`\n`;

test("an example an agent reads in a game is found in the game's own code or the corpus", () => {
	const dir = game({
		"AGENTS.md": example("-- src/Coins.luau\nlocal coins = 0\nreturn coins\n"),
		".agents/skills/write-tests/SKILL.md": example("local spec = true\n"),
		".baseplate/docs/testing.md": example("type Remotes = {}\n"),
		"src/Coins.luau": "local coins = 0\nlocal other = 1\nreturn coins\n",
	});
	assert.deepEqual(examplesMissing(dir, "luau", ["local spec = true", "type Remotes = {}"]), []);
});

test("an example found nowhere is named by file and first line", () => {
	const dir = game({
		"AGENTS.md": "```ts\nconst a = 1;\n```\n",
		".agents/skills/build-ui/SKILL.md": example("local stale = require(script.Parent.Gone)\n"),
		".baseplate/docs/ui.md": "```ts\nconst notInTheGame = 1;\n```\n",
		".baseplate/tooling/node_modules/x/SKILL.md": example("local packaged = true\n"),
	});
	assert.deepEqual(examplesMissing(dir, "luau", []), [
		".agents/skills/build-ui/SKILL.md, example 1: local stale = require(script.Parent.Gone)",
		".baseplate/docs/ui.md, example 1: const notInTheGame = 1;",
		"AGENTS.md, example 1: const a = 1;",
	]);
});

test("in a multi-place game, an example of a place's UI root is found in the corpus moved into a place", () => {
	const skill = '```tsx\nimport { Layer } from "../../../common/src/client/ui/layer";\n```\n';
	const corpus = ['import { Layer } from "./ui/layer";'];
	const single = game({ "AGENTS.md": skill });
	const multi = game({ "AGENTS.md": skill, "projects/common/src/.keep": "" });
	assert.equal(examplesMissing(single, "typescript", corpus).length, 1);
	assert.deepEqual(examplesMissing(multi, "typescript", corpus), []);
});

test("a path an agent reads to a file the game has elsewhere is named, and an example path is not", () => {
	const dir = game({
		"AGENTS.md":
			"Add a field in `src/shared/PlayerData.luau`, or write `src/shared/Settings.luau`. The UI root is `src/client/App.luau`.",
		"src/shared/playerdata/PlayerData.luau": "",
		"projects/lobby/src/client/App.luau": "",
	});
	assert.deepEqual(pathsMisplaced(dir), ["AGENTS.md: src/shared/PlayerData.luau"]);
});

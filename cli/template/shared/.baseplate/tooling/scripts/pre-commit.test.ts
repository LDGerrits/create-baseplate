import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { formatCommands } from "./pre-commit.ts";

test("the commit hook formats what the check formats, and leaves alone the files and formatters it does", () => {
	const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pre-commit-")));
	const back = process.cwd();
	try {
		process.chdir(root);
		for (const file of ["src/A.luau", "src/Old.luau", "src/a.ts", "src/old.ts"]) {
			fs.mkdirSync(path.dirname(file), { recursive: true });
			fs.writeFileSync(file, "");
		}
		const files = ["src/A.luau", "src/Old.luau", "src/a.ts", "src/old.ts"].map((file) => path.join(root, file));
		const tools = { stylua: true, biome: true };
		const known = { stylua: { "src/Old.luau": 2 }, format: { "src/old.ts": 1 } };
		assert.deepEqual(formatCommands(files, { tools, known, off: {} }), [
			'stylua "src/A.luau"',
			'biome check --write --no-errors-on-unmatched --files-ignore-unknown=true "src/a.ts"',
		]);
		assert.deepEqual(formatCommands(files, { tools, known: {}, off: { stylua: "the user's reason" } }), [
			'biome check --write --no-errors-on-unmatched --files-ignore-unknown=true "src/a.ts" "src/old.ts"',
		]);
	} finally {
		process.chdir(back);
		fs.rmSync(root, { recursive: true, force: true });
	}
});

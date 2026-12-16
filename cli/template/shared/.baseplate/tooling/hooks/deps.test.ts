import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { installed } from "./deps.ts";

test("a project's packages count as installed only once pnpm has installed the tooling's and the game's", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "deps-"));
	const write = (file: string) => {
		fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
		fs.writeFileSync(path.join(root, file), "");
	};
	try {
		// The hooks make node_modules/.cache before any install.
		write(".baseplate/tooling/node_modules/.cache/x");
		assert.equal(installed(root), false);
		write(".baseplate/tooling/node_modules/.modules.yaml");
		assert.equal(installed(root), true);
		write("wally.toml");
		assert.equal(installed(root), false);
		write("Packages/x.lua");
		assert.equal(installed(root), true);
		write("package.json");
		assert.equal(installed(root), false);
		write("node_modules/.modules.yaml");
		assert.equal(installed(root), true);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

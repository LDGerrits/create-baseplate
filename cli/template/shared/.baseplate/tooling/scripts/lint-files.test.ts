import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { codeOf } from "./lint-files.ts";

test("codeOf takes files and folders, all code without any, and says what names none", (t) => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-lint-"));
	t.after(() => fs.rmSync(root, { recursive: true, force: true }));
	for (const file of ["src/a.ts", "src/shop/b.tsx", "src/shop/c.luau", "src/shop/d.json", "tests/e2e/e.luau", "f.ts"]) {
		fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
		fs.writeFileSync(path.join(root, file), "");
	}
	const model = { root, roots: ["src"], tests: ["tests/e2e"] };
	assert.deepEqual(codeOf([], model), {
		files: ["src/a.ts", "src/shop/b.tsx", "src/shop/c.luau", "tests/e2e/e.luau"],
		none: [],
	});
	assert.deepEqual(codeOf(["src/shop", "src/shop/b.tsx", path.join(root, "src/a.ts")], model), {
		files: ["src/a.ts", "src/shop/b.tsx", "src/shop/c.luau"],
		none: [],
	});
	assert.deepEqual(codeOf(["f.ts", "src/gone.ts", "src/shop/d.json"], model), {
		files: [],
		none: ["f.ts", "src/gone.ts", "src/shop/d.json"],
	});
});

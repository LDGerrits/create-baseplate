import assert from "node:assert/strict";
import { test } from "node:test";
import { sideFolderErrors } from "./side-folders.ts";

const sideRoots = ["src/server", "src/client", "src/shared"];

test("code sits in a side folder, and no side folder in another", () => {
	assert.deepEqual(sideFolderErrors(["src/server/coins.ts", "src/client/ui/coins.tsx"], ["src"], sideRoots), []);
	assert.match(sideFolderErrors(["src/coins.ts"], ["src"], sideRoots)[0] ?? "", /holds three folders/);
	const nested = sideFolderErrors(["src/server/shop/client/a.ts", "src/server/shop/client/b.ts"], ["src"], sideRoots);
	assert.equal(nested.length, 1, "once per folder");
	assert.match(nested[0] ?? "", /goes in src\/client\//);
});

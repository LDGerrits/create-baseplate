import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { robloxTypes } from "./luau-types.ts";

test("without the network, fetching Roblox's types says so instead of crashing", async (t) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "luau-types-"));
	const cwd = process.cwd();
	process.chdir(dir);
	t.mock.method(globalThis, "fetch", () =>
		Promise.reject(new TypeError("fetch failed", { cause: new Error("offline") })),
	);
	try {
		const problem = await robloxTypes();
		assert.match(problem ?? "", /Couldn't fetch Roblox's types for luau-lsp [\d.]+ \(offline\): it needs the network/);
		assert.equal(fs.existsSync(path.join(dir, ".luau-lsp", "version")), false);
	} finally {
		process.chdir(cwd);
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

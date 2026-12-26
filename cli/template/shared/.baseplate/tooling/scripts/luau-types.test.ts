import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { PAUSES } from "../lib/download.ts";
import { ROBLOX_TYPES, robloxTypes } from "./luau-types.ts";

test("Roblox's types are fetched once per machine, and without the network a first time says so", async (t) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "luau-types-"));
	PAUSES.fill(0);
	const cwd = process.cwd();
	process.chdir(dir);
	t.mock.method(os, "homedir", () => dir);
	const offline = () =>
		Promise.reject(
			new TypeError("fetch failed", { cause: Object.assign(new AggregateError([]), { code: "ENOTFOUND" }) }),
		);
	const network = t.mock.method(globalThis, "fetch", offline);
	try {
		assert.match(
			(await robloxTypes()) ?? "",
			/Couldn't fetch Roblox's types for luau-lsp [\d.]+ \(ENOTFOUND\): it needs the network/,
		);
		assert.equal(fs.existsSync(path.join(dir, ".luau-lsp", "version")), false);

		network.mock.mockImplementation(() => Promise.resolve(new Response("declare game: DataModel")));
		assert.equal(await robloxTypes(), undefined);
		network.mock.mockImplementation(offline);
		fs.rmSync(path.join(dir, ".luau-lsp"), { recursive: true });
		assert.equal(await robloxTypes(), undefined, "another game, offline");
		assert.equal(fs.readFileSync(ROBLOX_TYPES, "utf8"), "declare game: DataModel");

		const cache = path.join(dir, ".cache", "create-baseplate");
		for (const file of fs.readdirSync(cache)) {
			fs.rmSync(path.join(cache, file));
			fs.mkdirSync(path.join(cache, file));
		}
		fs.rmSync(path.join(dir, ".luau-lsp"), { recursive: true });
		network.mock.mockImplementation(() => Promise.resolve(new Response("declare game: DataModel")));
		assert.equal(await robloxTypes(), undefined, "a copy that can't be read");
	} finally {
		process.chdir(cwd);
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

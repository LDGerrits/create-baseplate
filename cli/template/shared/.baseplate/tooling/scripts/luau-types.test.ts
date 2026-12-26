import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { PAUSES } from "../lib/download.ts";
import { markReadOnly, ROBLOX_TYPES, robloxTypes, seleneLibrary } from "./luau-types.ts";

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

test("Selene's library is asked for again when its download fails", {
	skip: process.platform === "win32" && "the stand-in for Selene is a shell script",
}, async (t) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "selene-library-"));
	PAUSES.fill(0);
	const [cwd, search] = [process.cwd(), process.env.PATH];
	process.chdir(dir);
	process.env.PATH = `${dir}${path.delimiter}${search}`;
	const warned = t.mock.method(console, "warn", () => undefined);
	const selene = (passesAt: number) =>
		fs.writeFileSync(
			"selene",
			`#!/bin/sh\necho x >> tries\n[ $(wc -l < tries) -ge ${passesAt} ] && touch roblox.yml\n`,
			{
				mode: 0o755,
			},
		);
	const tries = () => fs.readFileSync("tries", "utf8").trim().split("\n").length;
	try {
		fs.writeFileSync("selene.toml", "");
		selene(9);
		await seleneLibrary([]);
		assert.deepEqual([tries(), warned.mock.callCount()], [1, 1]);
		selene(3);
		await seleneLibrary();
		assert.deepEqual([tries(), warned.mock.callCount(), fs.existsSync("roblox.yml")], [3, 1, true]);
	} finally {
		process.chdir(cwd);
		process.env.PATH = search;
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("a property a script can't set is read-only, in the class that says so", () => {
	const types = (meshId: string, mass: string) =>
		[
			"declare extern type SpecialMesh extends FileMesh with",
			"\tMeshId: ContentId",
			"end",
			"declare extern type MeshPart extends TriangleMeshPart with",
			`\t${meshId}: ContentId`,
			"\tTextureID: ContentId",
			"\tfunction ApplyMesh(self, meshPart: MeshPart): nil",
			"end",
			"declare extern type BasePart extends PVInstance with",
			`\t${mass}: number`,
			"end",
		].join("\n");
	assert.equal(markReadOnly(types("MeshId", "Mass")), types("read MeshId", "read Mass"));
});

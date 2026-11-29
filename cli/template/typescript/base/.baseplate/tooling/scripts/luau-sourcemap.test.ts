import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { toSources } from "./luau-sourcemap.ts";

test("points a hand-written Luau module at its source, and leaves compiled TypeScript in out/", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "luau-sourcemap-"));
	const src = path.join(root, "src");
	const out = path.join(root, "out");
	fs.mkdirSync(path.join(src, "game"), { recursive: true });
	fs.writeFileSync(path.join(src, "game", "clamp.luau"), "return nil\n");
	const map = toSources(
		{
			name: "ReplicatedStorage",
			className: "ReplicatedStorage",
			children: [
				{ name: "clamp", className: "ModuleScript", filePaths: [path.join(out, "game", "clamp.luau")] },
				{ name: "shop", className: "ModuleScript", filePaths: [path.join(out, "game", "shop.luau")] },
				{ name: "world", className: "Folder", filePaths: [path.join(root, "world", "map.model.json")] },
			],
		},
		out,
		src,
	);
	assert.deepEqual(
		map.children?.map((child) => child.filePaths),
		[
			[path.join(src, "game", "clamp.luau")],
			[path.join(out, "game", "shop.luau")],
			[path.join(root, "world", "map.model.json")],
		],
	);
	fs.rmSync(root, { recursive: true, force: true });
});

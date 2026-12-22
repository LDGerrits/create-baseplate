import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { spawnSync } from "../lib/spawn.ts";

function check(files: Record<string, string>) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "check-place-"));
	try {
		for (const [file, text] of Object.entries(files)) {
			fs.mkdirSync(path.dirname(path.join(root, "out", file)), { recursive: true });
			fs.writeFileSync(path.join(root, "out", file), text);
		}
		const tree = {
			$className: "DataModel",
			ReplicatedStorage: { $className: "ReplicatedStorage", shared: { $path: "out" } },
		};
		fs.writeFileSync(path.join(root, "game.project.json"), JSON.stringify({ name: "game", tree }));
		const built = spawnSync("rojo", ["build", "game.project.json", "--output", "game.rbxl"], {
			cwd: root,
			encoding: "utf8",
		});
		assert.equal(built.status, 0, built.stderr);
		const script = path.join(import.meta.dirname, "check-place");
		return spawnSync("lune", ["run", script, "game.rbxl"], { cwd: root, encoding: "utf8" });
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
}

const shop = `TS.import(script, script.Parent, "price")
TS.import(script, script.Parent.Parent, "coins", "rules")
TS.import(script, game:GetService("ReplicatedStorage"), "shared", "shop", "price")
`;

test("every import of the game's own code has to be in the built place, a relative one too", () => {
	const whole = { "shop/buy.luau": shop, "shop/price.luau": "return 1", "coins/rules.luau": "return 1" };
	const passed = check(whole);
	assert.equal(passed.status, 0, passed.stdout + passed.stderr);

	const gone = check({ "shop/buy.luau": shop, "coins/other.luau": "return 1" });
	assert.equal(gone.status, 1);
	assert.match(gone.stdout, /ReplicatedStorage\.shared\.shop has no child "price"/);
	assert.match(gone.stdout, /ReplicatedStorage\.shared\.coins has no child "rules"/);
	assert.match(gone.stdout, /3 problems/);
});

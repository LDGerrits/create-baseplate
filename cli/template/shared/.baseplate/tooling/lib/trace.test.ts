import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { scriptsOf, sourceNamer } from "./trace.ts";

test("an error's script is named by its file, on the server and in a player's copy", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trace-"));
	const before = process.cwd();
	try {
		process.chdir(dir);
		for (const file of ["src/server/coins/Coins.server.luau", "src/client/Ui.client.luau"]) {
			fs.mkdirSync(path.dirname(file), { recursive: true });
			fs.writeFileSync(file, "");
		}
		fs.writeFileSync(
			"default.project.json",
			JSON.stringify({
				tree: {
					ServerScriptService: { $path: "src/server" },
					StarterPlayer: { StarterPlayerScripts: { $path: "src/client" } },
				},
			}),
		);
		const named = sourceNamer(scriptsOf("default.project.json"));
		const shown = (file: string) => path.relative(process.env.ROOT ?? process.cwd(), path.resolve(file));
		assert.equal(
			named("ServerScriptService.coins.Coins:5: oh no"),
			`ServerScriptService.coins.Coins:5 → ${shown("src/server/coins/Coins.server.luau")}:5: oh no`,
		);
		assert.equal(
			named("Players.Tester.PlayerScripts.Ui:2"),
			`Players.Tester.PlayerScripts.Ui:2 → ${shown("src/client/Ui.client.luau")}:2`,
		);
		assert.equal(named("ReplicatedStorage.Unknown:1"), "ReplicatedStorage.Unknown:1");
	} finally {
		process.chdir(before);
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

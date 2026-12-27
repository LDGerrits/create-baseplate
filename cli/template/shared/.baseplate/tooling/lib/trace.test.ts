import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { copied, foldPackageFrames, gameTrace, mounted, scriptsOf, sourceNamer } from "./trace.ts";

test("a player's copy of a script and the one it was copied from lead to each other", () => {
	const store = "StarterPlayer.StarterPlayerScripts.store";
	assert.equal(copied(store), "Players.LocalPlayer.PlayerScripts.store");
	for (const original of [store, "StarterGui.Shop.Open", "StarterPack.Sword.Swing"])
		assert.equal(mounted(copied(original) ?? ""), original);
	assert.equal(copied("StarterPlayer.StarterCharacterScripts.Run"), "Players.LocalPlayer.Character.Run");
	assert.equal(copied("ReplicatedStorage.shared.slices"), undefined);
});

test("an error's script is named by its file, on the server and in a player's copy", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trace-"));
	const before = process.cwd();
	try {
		process.chdir(dir);
		for (const file of ["src/server/coins/Coins.server.luau", "src/client/Ui.client.luau", "code/Run.client.luau"]) {
			fs.mkdirSync(path.dirname(file), { recursive: true });
			fs.writeFileSync(file, "");
		}
		fs.writeFileSync(
			"default.project.json",
			JSON.stringify({
				tree: {
					ServerScriptService: { $path: "src/server" },
					StarterPlayer: {
						StarterPlayerScripts: { $path: "src/client" },
						StarterCharacterScripts: { $path: "code" },
					},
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
		assert.equal(named("Workspace.Tester.Run:3"), `Workspace.Tester.Run:3 → ${shown("code/Run.client.luau")}:3`);
		assert.equal(named("ReplicatedStorage.Unknown:1"), "ReplicatedStorage.Unknown:1");
	} finally {
		process.chdir(before);
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("a run of a package's frames is folded into a count, and the game's frames stay", () => {
	const trace = [
		"ReplicatedStorage.Packages._Index.littensy_charm@0.11.1.charm:807: effect error stacktrace",
		"  Players.Tester.PlayerScripts.coins.Coins:17 function Position",
		"  ReplicatedStorage.Packages._Index.centau_vide@0.4.1.vide.graph:170 function evaluate_node",
		"  ReplicatedStorage.Packages._Index.centau_vide@0.4.1.vide.apply:86 function process_properties",
		"  Players.Tester.PlayerScripts.App:22",
		"  ReplicatedStorage.rbxts_include.node_modules.@rbxts.vide.src.show:30",
		"",
	].join("\n");
	assert.equal(
		foldPackageFrames(trace),
		[
			"ReplicatedStorage.Packages._Index.littensy_charm@0.11.1.charm:807: effect error stacktrace",
			"  Players.Tester.PlayerScripts.coins.Coins:17 function Position",
			"  … 2 frames in packages",
			"  Players.Tester.PlayerScripts.App:22",
			"  … 1 frame in packages",
			"",
		].join("\n"),
	);
});

test("an error React caught and raised again leads with what the component raised", () => {
	const scheduler = "ReplicatedStorage.rbxts_include.node_modules.@rbxts-js.Scheduler.Scheduler";
	assert.equal(
		foldPackageFrames(
			[
				`${scheduler}:335: ${scheduler}:312: `,
				"------ Error caught by React ------",
				"no such coin",
				"------ Error caught by React ------",
				"StarterPlayer.StarterPlayerScripts.coins.coins:11 function Coins",
				`${scheduler}:320`,
			].join("\n"),
		),
		"no such coin\nStarterPlayer.StarterPlayerScripts.coins.coins:11 function Coins\n… 1 frame in packages",
	);
});

test("a trace with none of the game's frames isn't shown", () => {
	const named = (text: string) => text;
	assert.equal(gameTrace("ReplicatedStorage.Packages._Index.a@1.a.b:3 function b\n", named), undefined);
	assert.equal(gameTrace(undefined, named), undefined);
	assert.equal(
		gameTrace("ServerScriptService.shop.Shop:4 function buy\nReplicatedStorage.Packages._Index.a@1.a.b:3", named),
		"ServerScriptService.shop.Shop:4 function buy\n… 1 frame in packages",
	);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { leftOutIn, leftOutReport } from "./left-out.ts";

const HEAD =
	"r-interface play: asset left out of the world: Player.Head: https://assetdelivery.roblox.com/v1/asset/?id=123480233606534: HTTP 401, authentication required (not drawn)";
const SPAWN =
	"r-interface play: asset left out of the world: SpawnLocation: rbxasset://textures/SpawnLocation.png not found (its decal is not drawn)";
const IMAGE =
	"r-interface play: image left out of the GUI: Players.Player.PlayerGui.Shop.Icon: rbxassetid://1: asset 1 unavailable from asset delivery (404: Request asset was not found)";

test("reads what was left out and why from r-interface's line, and nothing from other lines", () => {
	assert.deepEqual(leftOutIn(SPAWN), {
		what: "SpawnLocation",
		why: "rbxasset://textures/SpawnLocation.png not found (its decal is not drawn)",
	});
	assert.equal(leftOutIn(HEAD)?.what, "Player.Head");
	assert.deepEqual(leftOutIn(IMAGE), {
		what: "Players.Player.PlayerGui.Shop.Icon",
		why: "rbxassetid://1: asset 1 unavailable from asset delivery (404: Request asset was not found)",
	});
	assert.equal(leftOutIn("r-interface play: the place started in 0.7 s"), undefined);
});

test("lists each once, and says how to get a refused asset drawn", () => {
	const all = [HEAD, SPAWN, HEAD].map((line) => leftOutIn(line)).filter((each) => each !== undefined);
	assert.deepEqual(leftOutReport(all, false), [
		"! not drawn in the pictures (the game itself runs as before):",
		"  Player.Head: Roblox won't send it without a key (HTTP 401)",
		"  SpawnLocation: rbxasset://textures/SpawnLocation.png not found (its decal is not drawn)",
		"  To draw private assets, set ROBLOX_ASSET_DELIVERY_API_KEY in .env (see .env.example)",
	]);
	assert.match(leftOutReport(all, true).at(-1) ?? "", /is set, but its account can't read/);
	assert.deepEqual(leftOutReport([], false), []);
});

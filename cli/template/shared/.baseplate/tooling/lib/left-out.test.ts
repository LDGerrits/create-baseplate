import assert from "node:assert/strict";
import { test } from "node:test";
import { leftOutReport } from "./left-out.ts";

const refused = (name: string, id: string) =>
	`${name}: https://assetdelivery.roblox.com/v1/asset/?id=${id}: HTTP 401, authentication required (not drawn)`;
const HEAD = refused("Player.Head", "123480233606534");
const SWORD = refused("Workspace.Sword", "123");
const SPAWN = "SpawnLocation: rbxasset://textures/SpawnLocation.png not found (its decal is not drawn)";

const report = (reasons: string[], keySet = false) =>
	leftOutReport({ reasons: reasons.map((reason) => ({ kind: "asset", count: 1, reason })) }, keySet);

test("lists what was left out, and says how to get a refused asset drawn", () => {
	assert.deepEqual(report([SWORD]), [
		"! not drawn in the pictures (the game itself runs as before):",
		`  ${SWORD}`,
		"  To draw private assets (401 or 403), set ROBLOX_ASSET_DELIVERY_API_KEY in .env (mise run doc keys)",
	]);
	assert.match(report([SWORD], true).at(-1) ?? "", /is set, but its account can't read/);
	assert.deepEqual(report([]), []);
	assert.deepEqual(leftOutReport(undefined, false), []);
});

test("a new game gets one line, on the player's missing head", () => {
	const [line, ...rest] = report([HEAD, SPAWN]);
	assert.match(line ?? "", /no head in the pictures/);
	assert.deepEqual(rest, []);
	assert.deepEqual(report([SPAWN]), []);
	assert.equal(report([HEAD, SPAWN, SWORD]).length, 4);
	assert.ok(report([HEAD], true).some((each) => each.includes("Player.Head")));
});

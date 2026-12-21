import assert from "node:assert/strict";
import { test } from "node:test";
import { leftOutReport } from "./left-out.ts";

const HEAD =
	"Player.Head: https://assetdelivery.roblox.com/v1/asset/?id=123480233606534: HTTP 401, authentication required (not drawn)";
const SPAWN = "SpawnLocation: rbxasset://textures/SpawnLocation.png not found (its decal is not drawn)";

test("lists what was left out, and says how to get a refused asset drawn", () => {
	const spawn = { kind: "asset", count: 1, reason: SPAWN };
	const notDrawn = { reasons: [{ kind: "asset", count: 2, reason: HEAD }, spawn] };
	assert.deepEqual(leftOutReport(notDrawn, false), [
		"! not drawn in the pictures (the game itself runs as before):",
		`  ${HEAD}`,
		`  ${SPAWN}`,
		"  To draw private assets (401 or 403), set ROBLOX_ASSET_DELIVERY_API_KEY in .env (see .env.example)",
	]);
	assert.match(leftOutReport(notDrawn, true).at(-1) ?? "", /is set, but its account can't read/);
	assert.equal(leftOutReport({ reasons: [spawn] }, false).length, 2);
	assert.deepEqual(leftOutReport({ reasons: [] }, false), []);
	assert.deepEqual(leftOutReport(undefined, false), []);
});

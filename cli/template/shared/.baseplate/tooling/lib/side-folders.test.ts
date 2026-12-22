import assert from "node:assert/strict";
import { test } from "node:test";
import { type Mount, sideOf } from "./game.ts";
import { placementErrors } from "./side-folders.ts";

const mount = (path: string, ...instance: string[]): Mount => ({
	place: "game",
	path,
	instance,
	side: sideOf(instance),
	optional: false,
});
const errors = (mounts: Mount[], ...files: string[]) => placementErrors(files, mounts, "default.project.json");

const bySide = [
	mount("src/server", "ServerScriptService"),
	mount("src/client", "StarterPlayer", "StarterPlayerScripts"),
	mount("src/shared", "ReplicatedStorage", "Shared"),
];

test("a source is in something the project file mounts, whatever its name", () => {
	assert.deepEqual(errors(bySide, "src/server/coins.ts", "src/client/ui/coins.tsx"), []);
	assert.match(errors(bySide, "src/coins.ts")[0] ?? "", /mounts no folder.*src\/server, src\/client, src\/shared/);
	assert.deepEqual(errors([mount("code/Game", "ReplicatedStorage", "Game")], "code/Game/Prices.luau"), []);
	assert.deepEqual(errors([mount("src/Prices.luau", "ReplicatedStorage", "Prices")], "src/Prices.luau"), []);
});

test("no server folder is in what clients get, and no client folder in what they don't", () => {
	const nested = errors(bySide, "src/server/shop/client/a.ts", "src/server/shop/client/b.ts");
	assert.equal(nested.length, 1, "once per folder");
	assert.match(nested[0] ?? "", /src\/server\/shop\/client\/ never leaves the server/);
	assert.match(errors(bySide, "src/shared/shop/Server/Save.luau")[0] ?? "", /is sent to every client/);
	assert.match(errors(bySide, "src/client/server/save.ts")[0] ?? "", /is sent to every client/);
	assert.deepEqual(errors(bySide, "src/shared/client/a.ts", "src/server/shop/shared/b.ts"), []);
});

test("a side folder with its own mount is on that mount's side", () => {
	const byFeature = [
		mount("src/shop", "ReplicatedStorage", "shop"),
		mount("src/shop/server", "ServerScriptService", "shop"),
	];
	assert.deepEqual(errors(byFeature, "src/shop/prices.ts", "src/shop/server/shop-service.ts"), []);
});

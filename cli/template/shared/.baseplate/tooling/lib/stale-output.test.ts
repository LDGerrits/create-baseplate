import assert from "node:assert/strict";
import { test } from "node:test";
import type { Mount } from "./game.ts";
import { missingModule } from "./stale-output.ts";

const mount = (path: string, instance: string[], side: Mount["side"]): Mount => ({
	place: "game",
	path,
	instance,
	side,
	optional: false,
});
const model = {
	mounts: [
		mount("src/shared", ["ReplicatedStorage", "shared"], "shared"),
		mount("src/client", ["StarterPlayer", "StarterPlayerScripts"], "client"),
	],
	files: ["src/client/coins/coins.story.tsx", "src/client/coins/coins.tsx", "src/shared/slices.ts"],
};
const waits = (parent: string, child: string) =>
	missingModule(`Infinite yield possible on '${parent}:WaitForChild("${child}")'`, model);

test("a module the game waits for in vain is named after its source", () => {
	assert.equal(waits("ReplicatedStorage.shared", "slices"), "src/shared/slices.ts");
	assert.equal(waits("Players.Player.PlayerScripts.coins", "coins"), "src/client/coins/coins.tsx");
	assert.equal(waits("Players.Player.PlayerScripts", "coins"), "src/client/coins/coins.story.tsx", "a whole folder");
});

test("waiting for something that is no module of the game isn't one that is missing", () => {
	assert.equal(waits("Workspace", "Map"), undefined);
	assert.equal(waits("ReplicatedStorage.shared", "slice"), undefined);
	assert.equal(missingModule("Script timeout", model), undefined);
});

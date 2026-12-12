import { describe, expect, it } from "@rbxts/jest-globals";
import { DEFAULT_PLAYER_DATA } from "./player-data";
import { ownPlayerData, ownPlayerDataAction, playerDataSlice } from "./player-data-slice";

describe("playerDataSlice", () => {
	it("adds coins to a loaded player only", () => {
		const slice = playerDataSlice.clone();
		slice.loadPlayerData("a", DEFAULT_PLAYER_DATA);
		slice.addCoins("a", 3);
		slice.addCoins("b", 3);
		expect(slice.getState()).toEqual({ a: { coins: 3 } });
	});

	it("sends a player only the changes to their own data", () => {
		expect(ownPlayerDataAction("a", { name: "addCoins", arguments: ["a", 3] })).toEqual({
			name: "addCoins",
			arguments: ["a", 3],
		});
		expect(ownPlayerDataAction("a", { name: "addCoins", arguments: ["b", 3] })).toBeUndefined();
		expect(ownPlayerDataAction("a", { name: "setSecondsLeft", arguments: ["b"] })).toEqual({
			name: "setSecondsLeft",
			arguments: ["b"],
		});
	});

	it("hydrates a player with only their own data", () => {
		expect(ownPlayerData("a", { a: { coins: 1 }, b: { coins: 2 } })).toEqual({ a: { coins: 1 } });
		expect(ownPlayerData("c", { a: { coins: 1 } })).toEqual({});
	});
});

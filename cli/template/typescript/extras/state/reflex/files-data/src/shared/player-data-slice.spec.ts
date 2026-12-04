import { describe, expect, it } from "@rbxts/jest-globals";
import { DEFAULT_PLAYER_DATA } from "./player-data";
import { playerDataSlice } from "./player-data-slice";

describe("playerDataSlice", () => {
	it("adds coins to a loaded player only", () => {
		const slice = playerDataSlice.clone();
		slice.loadPlayerData("a", DEFAULT_PLAYER_DATA);
		slice.addCoins("a", 3);
		slice.addCoins("b", 3);
		expect(slice.getState()).toEqual({ a: { coins: 3 } });
	});
});

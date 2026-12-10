import { describe, expect, it } from "@rbxts/jest-globals";
import { getPlayerData, setPlayerData, updatePlayerData } from "./player-data-state";

describe("playerDataState", () => {
	it("changes only a player whose data is loaded", () => {
		setPlayerData("loaded", { coins: 0 });

		for (const name of ["loaded", "missing"]) {
			updatePlayerData(name, (data) => ({ ...data, coins: data.coins + 1 }));
		}

		expect(getPlayerData("loaded")).toEqual({ coins: 1 });
		expect(getPlayerData("missing")).toBeUndefined();
	});
});

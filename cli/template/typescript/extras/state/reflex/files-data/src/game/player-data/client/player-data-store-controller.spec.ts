import { afterEach, describe, expect, it } from "@rbxts/jest-globals";
import { store } from "../../store/client/client-store";
import { DEFAULT_PLAYER_DATA } from "../shared/player-data";
import { PlayerDataController } from "./player-data-controller";
import { selectCoins, selectPlayerData } from "./player-data-slice";
import { PlayerDataStoreController } from "./player-data-store-controller";

describe("PlayerDataStoreController", () => {
	afterEach(() => {
		store.resetState();
	});

	it("puts each copy the server sends into the store", () => {
		const playerData = new PlayerDataController();
		new PlayerDataStoreController(playerData).onStart();
		expect(store.getState(selectPlayerData)).toBeUndefined();
		playerData.receive({ ...DEFAULT_PLAYER_DATA, coins: 5 });
		expect(store.getState(selectCoins)).toBe(5);
		playerData.receive({ ...DEFAULT_PLAYER_DATA, coins: 8 });
		expect(store.getState(selectCoins)).toBe(8);
	});

	it("takes the copy that arrived before it started", () => {
		const playerData = new PlayerDataController();
		playerData.receive({ ...DEFAULT_PLAYER_DATA, coins: 3 });
		new PlayerDataStoreController(playerData).onStart();
		expect(store.getState(selectCoins)).toBe(3);
	});
});

import { beforeAll, describe, expect, it } from "@rbxts/jest-globals";
import { setConfig } from "@rbxts/lapis";
import DataStoreServiceMock from "@rbxts/lapis-mockdatastore";
import { RunService } from "@rbxts/services";
import { gameStorage } from "./game-storage";
import { DEFAULT_SAVED_PLAYER_DATA } from "./saved-player-data";
import { seedPlayerData } from "./seed-player-data";

let collections = 0;
const noCancel = () => false;
const notLost = () => {};

// Lapis and its mock DataStore move only on RunService.PostSimulation, which fires only while physics
// runs. It does in ree, Studio's play mode and a live server, but not in an Open Cloud execution
// session (`mise run test:engine` in CI), where a load would wait forever; there these skip.
const whileSimulating = RunService.IsRunning() ? describe : describe.skip;

whileSimulating("Lapis storage", () => {
	const store = new DataStoreServiceMock();
	beforeAll(() => {
		setConfig({ dataStoreService: store });
	});

	it("starts a new player with the defaults", () => {
		const data = gameStorage(`Test_${++collections}`).open(1, noCancel, notLost);
		expect(data?.read()).toEqual(DEFAULT_SAVED_PLAYER_DATA);
	});

	it("loads data saved by an earlier version", () => {
		// Saved before any migration existed, when a player's data was only this. The migration adds the rest.
		seedPlayerData(store, "Test_Earlier", 7, { coins: 5 });
		expect(gameStorage("Test_Earlier").open(7, noCancel, notLost)?.read()).toEqual({ coins: 5, purchaseIds: [], lastDailyBonus: 0 });
	});

	it("gives data the previous version saved the field added since", () => {
		// Saved after the first migration, before the daily bonus's field existed.
		seedPlayerData(store, "Test_Previous", 8, { coins: 5, purchaseIds: ["x"] }, 1);
		expect(gameStorage("Test_Previous").open(8, noCancel, notLost)?.read()).toEqual({
			coins: 5,
			purchaseIds: ["x"],
			lastDailyBonus: 0,
		});
	});

	it("saves at once, and keeps what it saved for the next session", () => {
		const name = `Test_${++collections}`;
		const data = gameStorage(name).open(2, noCancel, notLost);
		data?.write({ coins: 7, lastDailyBonus: 0, purchaseIds: ["a"] });
		expect(data?.save((saved) => saved.purchaseIds.includes("a"))).toBe(true);
		const saved = (store as unknown as DataStoreService).GetDataStore(name).GetAsync<{ data: { coins: number } }>(
			"Player_2",
		)[0];
		expect(saved?.data.coins).toBe(7);
	});
});

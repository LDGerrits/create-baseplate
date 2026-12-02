import { describe, expect, it } from "@rbxts/jest-globals";
import ProfileStore from "@rbxts/profile-store";
import { gameStorage } from "./game-storage";
import { DEFAULT_SAVED_PLAYER_DATA } from "./saved-player-data";
import { seedPlayerData } from "./seed-player-data";

let stores = 0;
const newStore = () => ProfileStore.New(`Test_${++stores}`, DEFAULT_SAVED_PLAYER_DATA).Mock;
const noCancel = () => false;
const notLost = () => {};

describe("ProfileStore storage", () => {
	it("starts a new player with the defaults", () => {
		expect(gameStorage(newStore()).open(1, noCancel, notLost)?.read()).toEqual(DEFAULT_SAVED_PLAYER_DATA);
	});

	it("loads data saved by an earlier version", () => {
		const store = newStore();
		// Saved when a player's data was only coins. A field added since is the default's, from Reconcile.
		seedPlayerData(store, 4, { coins: 5 });
		expect(gameStorage(store).open(4, noCancel, notLost)?.read()).toEqual({ ...DEFAULT_SAVED_PLAYER_DATA, coins: 5 });
	});

	it("saves until a save holds the change, and keeps it for the next session", () => {
		const store = newStore();
		const storage = gameStorage(store);
		const data = storage.open(2, noCancel, notLost);
		data?.write({ coins: 7, lastDailyBonus: 0, purchaseIds: ["a"] });
		expect(data?.save((saved) => saved.purchaseIds.includes("a"))).toBe(true);
		data?.close();
		expect(storage.open(2, noCancel, notLost)?.read()).toEqual({ coins: 7, lastDailyBonus: 0, purchaseIds: ["a"] });
	});

	it("gives up on a save when the session ends first", () => {
		const data = gameStorage(newStore()).open(5, noCancel, notLost);
		data?.write({ coins: 1, lastDailyBonus: 0, purchaseIds: [] });
		task.defer(() => {
			data?.close();
		});
		expect(data?.save((saved) => saved.coins === 2)).toBe(false);
	});

	it("doesn't call the session lost when this server closes it", () => {
		let lost = false;
		const data = gameStorage(newStore()).open(3, noCancel, () => {
			lost = true;
		});
		data?.close();
		expect(lost).toBe(false);
	});
});

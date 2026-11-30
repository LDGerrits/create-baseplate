import { beforeAll, describe, expect, it } from "@rbxts/jest-globals";
import { setConfig } from "@rbxts/lapis";
import DataStoreServiceMock from "@rbxts/lapis-mockdatastore";
import { RunService } from "@rbxts/services";
import { DEFAULT_PLAYER_DATA, type PlayerData } from "./player-data";
import { PlayerDataService } from "./player-data-service";
import { seedPlayerData } from "./seed-player-data";

let collections = 0;
const newService = () => PlayerDataService.withCollection(`Test_${++collections}`);

// A Player can't be made in a spec.
const fakePlayer = (userId: number) => ({ UserId: userId, Parent: game, Kick: () => {} }) as unknown as Player;

// Lapis and its mock DataStore move only on RunService.PostSimulation, which fires only while physics
// runs. It does in ree, Studio's play mode and a live server, but not in an Open Cloud execution
// session (`mise run test:engine` in CI), where a load would wait forever; there these skip.
const whileSimulating = RunService.IsRunning() ? describe : describe.skip;

describe("PlayerDataService", () => {
	const store = new DataStoreServiceMock();
	beforeAll(() => {
		setConfig({ dataStoreService: store });
	});

	whileSimulating("with data loaded", () => {
		it("starts a new player with the defaults", async () => {
			const service = newService();
			expect(await service.load(1)).toBe(true);
			expect(service.get(1)).toMatchObject(DEFAULT_PLAYER_DATA);
		});

		it("loads data saved by an earlier version", async () => {
			// Saved before any migration existed, when a player's data was only this.
			seedPlayerData(store, "Test_Earlier", 7, { coins: 5 });
			const service = PlayerDataService.withCollection("Test_Earlier");
			expect(await service.load(7)).toBe(true);
			expect(service.get(7)).toEqual({ coins: 5 });
		});

		it("keeps an update after the player leaves and rejoins", async () => {
			const service = newService();
			await service.load(1);
			service.update(1, (data) => ({ ...data, coins: data.coins + 5 }));
			service.release(1);
			expect(service.get(1)).toBeUndefined();
			await service.load(1);
			expect(service.get(1)?.coins).toBe(5);
		});

		it("announces a player's data once it has loaded", async () => {
			const service = newService();
			const player = fakePlayer(20);
			const heard: Array<Readonly<PlayerData>> = [];
			service.loaded.Connect((who, data) => {
				if (who === player) heard.push(data);
			});
			const before: Array<Readonly<PlayerData>> = [];
			service.whenLoaded(player, (_, data) => {
				before.push(data);
			});
			expect(before).toEqual([]);
			await service.join(player);
			expect(heard).toEqual([service.get(20)]);
			expect(before).toEqual([service.get(20)]);
		});

		it("runs a whenLoaded callback at once for a player who has loaded", async () => {
			const service = newService();
			const player = fakePlayer(21);
			await service.join(player);
			let called = false;
			service.whenLoaded(player, () => {
				called = true;
			});
			expect(called).toBe(true);
		});

		it("drops a whenLoaded callback of a player who leaves first", async () => {
			const service = newService();
			const player = fakePlayer(22);
			let called = false;
			service.whenLoaded(player, () => {
				called = true;
			});
			service.release(22);
			await service.join(player);
			expect(called).toBe(false);
		});
	});

	it("changes nothing for a player who isn't loaded", () => {
		expect(newService().update(2, (data) => data)).toBe(false);
	});
});

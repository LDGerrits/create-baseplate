import { describe, expect, it } from "@rbxts/jest-globals";
import ProfileStore from "@rbxts/profile-store";
import { DEFAULT_PLAYER_DATA, type PlayerData } from "../shared/player-data";
import { PlayerDataSender } from "./player-data-sender";
import { PlayerDataService } from "./player-data-service";
import { seedPlayerData } from "./seed-player-data";

let stores = 0;
const newStore = () => ProfileStore.New(`Test_${++stores}`, DEFAULT_PLAYER_DATA).Mock;
const newService = () => PlayerDataService.withStore(newStore());

// A Player can't be made in a spec.
const fakePlayer = (userId: number) => ({ UserId: userId, Parent: game, Kick: () => {} }) as unknown as Player;

describe("PlayerDataService", () => {
	it("starts a new player with the defaults", () => {
		const service = newService();
		expect(service.load(1)).toBe(true);
		expect(service.get(1)).toMatchObject(DEFAULT_PLAYER_DATA);
	});

	it("keeps an update after the player leaves and rejoins", () => {
		const service = newService();
		service.load(1);
		service.update(1, (data) => ({ ...data, coins: data.coins + 5 }));
		service.release(1);
		expect(service.get(1)).toBeUndefined();
		service.load(1);
		expect(service.get(1)?.coins).toBe(5);
	});

	it("loads data saved by an earlier version", () => {
		const store = ProfileStore.New("Test_Earlier", DEFAULT_PLAYER_DATA).Mock;
		// Saved when a player's data was only coins. A field added since is the default's, from Reconcile.
		seedPlayerData(store, 4, { coins: 5 });
		const service = PlayerDataService.withStore(store);
		expect(service.load(4)).toBe(true);
		expect(service.get(4)).toEqual({ ...DEFAULT_PLAYER_DATA, coins: 5 });
	});

	it("changes nothing for a player who isn't loaded", () => {
		expect(newService().update(2, (data) => data)).toBe(false);
	});

	it("announces a player's data once it has loaded", () => {
		const service = newService();
		const player = fakePlayer(10);
		const heard: Array<Readonly<PlayerData>> = [];
		service.loaded.Connect((who, data) => {
			if (who === player) heard.push(data);
		});
		const before: Array<Readonly<PlayerData>> = [];
		service.whenLoaded(player, (_, data) => {
			before.push(data);
		});
		expect(before).toEqual([]);
		service.join(player);
		expect(heard).toEqual([service.get(10)]);
		expect(before).toEqual([service.get(10)]);
	});

	it("calls onPlayerLoaded for each player once their data has loaded, and for players loaded before it listened", () => {
		const service = newService();
		const heard: number[] = [];
		const listener = {
			onPlayerLoaded(player: Player, data: Readonly<PlayerData>) {
				heard.push(player.UserId, data.coins);
			},
		};
		service.join(fakePlayer(14));
		service.addListener(listener);
		expect(heard).toEqual([14, 0]);
		service.join(fakePlayer(15));
		expect(heard).toEqual([14, 0, 15, 0]);
	});

	it("runs a whenLoaded callback at once for a player who has loaded", () => {
		const service = newService();
		const player = fakePlayer(11);
		service.join(player);
		let called = false;
		service.whenLoaded(player, () => {
			called = true;
		});
		expect(called).toBe(true);
	});

	it("drops a whenLoaded callback of a player who leaves first", () => {
		const service = newService();
		const player = fakePlayer(12);
		let called = false;
		service.whenLoaded(player, () => {
			called = true;
		});
		service.release(12);
		service.join(player);
		expect(called).toBe(false);
	});

	it("sends a player their data once it has loaded, and after each change", () => {
		const sent: Array<Readonly<PlayerData>> = [];
		const frames: Array<() => void> = [];
		const sender = new PlayerDataSender(
			(_, data) => sent.push(data),
			(callback) => frames.push(callback),
		);
		const endFrame = () => {
			const ending = [...frames];
			frames.clear();
			for (const callback of ending) callback();
		};
		const service = PlayerDataService.withStore(newStore(), sender);
		service.join(fakePlayer(13));
		endFrame();
		expect(sent).toEqual([DEFAULT_PLAYER_DATA]);
		service.update(13, (data) => ({ ...data, coins: 1 }));
		service.update(13, (data) => ({ ...data, coins: 2 }));
		service.update(13, (data) => data);
		endFrame();
		expect(sent).toEqual([DEFAULT_PLAYER_DATA, { ...DEFAULT_PLAYER_DATA, coins: 2 }]);
	});

	it("saves at once, and returns once the store holds the save", () => {
		const store = newStore();
		const service = PlayerDataService.withStore(store);
		service.load(14);
		service.update(14, (data) => ({ ...data, coins: 7 }));
		expect(service.save(14, (saved) => saved.coins === 7)).toBe(true);
		expect(store.GetAsync("Player_14")?.Data.coins).toBe(7);
	});

	it("doesn't save the data of a player who isn't loaded", () => {
		expect(newService().save(15, () => true)).toBe(false);
	});

	it("gives up on a save when the session ends first", () => {
		const service = newService();
		service.load(16);
		service.update(16, (data) => ({ ...data, coins: 1 }));
		task.defer(() => {
			service.release(16);
		});
		expect(service.save(16, (saved) => saved.coins === 1)).toBe(false);
	});
});

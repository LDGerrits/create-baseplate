import { describe, expect, it } from "@rbxts/jest-globals";
import { DEFAULT_PLAYER_DATA, type PlayerData } from "../shared/player-data";
import { MemoryStorage } from "./memory-storage";
import { PlayerDataSender } from "./player-data-sender";
import { PlayerDataService } from "./player-data-service";

// A Player can't be made in a spec.
const fakePlayer = (userId: number) => {
	const player = {
		UserId: userId,
		Parent: game as Instance | undefined,
		kicked: undefined as string | undefined,
		Kick(message: string) {
			player.kicked = message;
		},
	};
	return player as unknown as Player & { kicked: string | undefined };
};

/** A sender that sends only when the spec ends a frame, and what it sent. */
function frameSender() {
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
	return { sender, sent, endFrame };
}

describe("PlayerDataService", () => {
	it("starts a new player with the defaults", () => {
		const service = PlayerDataService.withStorage(new MemoryStorage());
		expect(service.load(1)).toBe(true);
		expect(service.get(1)).toEqual(DEFAULT_PLAYER_DATA);
	});

	it("keeps an update after the player leaves and rejoins", () => {
		const service = PlayerDataService.withStorage(new MemoryStorage());
		service.load(1);
		service.update(1, (data) => ({ ...data, coins: data.coins + 5 }));
		service.release(1);
		expect(service.get(1)).toBeUndefined();
		service.load(1);
		expect(service.get(1)?.coins).toBe(5);
	});

	it("calls onPlayerLoaded for each player once their data has loaded, and for players loaded before it listened", () => {
		const service = PlayerDataService.withStorage(new MemoryStorage());
		const heard: number[] = [];
		const listener = {
			onPlayerLoaded(player: Player, data: Readonly<PlayerData>) {
				heard.push(player.UserId, data.coins);
			},
		};
		service.join(fakePlayer(1));
		service.addListener(listener);
		expect(heard).toEqual([1, 0]);
		service.join(fakePlayer(2));
		expect(heard).toEqual([1, 0, 2, 0]);
	});

	it("runs a whenLoaded callback once the player's data loads, or at once when it has", () => {
		const service = PlayerDataService.withStorage(new MemoryStorage());
		const player = fakePlayer(1);
		const heard: number[] = [];
		service.whenLoaded(player, (who) => heard.push(who.UserId));
		expect(heard).toEqual([]);
		service.join(player);
		expect(heard).toEqual([1]);
		service.whenLoaded(player, (who) => heard.push(who.UserId));
		expect(heard).toEqual([1, 1]);
	});

	it("drops a whenLoaded callback of a player who leaves first", () => {
		const service = PlayerDataService.withStorage(new MemoryStorage());
		const player = fakePlayer(1);
		let called = false;
		service.whenLoaded(player, () => {
			called = true;
		});
		service.release(1);
		service.join(player);
		expect(called).toBe(false);
	});

	it("sends a player their data once it has loaded, and after each change, at most once a frame", () => {
		const { sender, sent, endFrame } = frameSender();
		const service = PlayerDataService.withStorage(new MemoryStorage(), sender);
		service.join(fakePlayer(1));
		endFrame();
		expect(sent).toEqual([DEFAULT_PLAYER_DATA]);
		service.update(1, (data) => ({ ...data, coins: 1 }));
		service.update(1, (data) => ({ ...data, coins: 2 }));
		service.update(1, (data) => data);
		endFrame();
		expect(sent).toEqual([DEFAULT_PLAYER_DATA, { ...DEFAULT_PLAYER_DATA, coins: 2 }]);
	});

	it("keeps the server's bookkeeping out of the player's copy, and through an update", () => {
		const { sender, sent, endFrame } = frameSender();
		const storage = new MemoryStorage();
		const service = PlayerDataService.withStorage(storage, sender);
		service.join(fakePlayer(1));
		service.commit(
			1,
			(saved) => ({ ...saved, purchaseIds: ["a"] }),
			() => true,
		);
		service.update(1, (data) => ({ ...data, coins: data.coins + 1 }));
		endFrame();
		expect(sent).toEqual([{ coins: 1, lastDailyBonus: 0 }]);
		service.release(1);
		expect(storage.saved.get(1)).toEqual({ coins: 1, lastDailyBonus: 0, purchaseIds: ["a"] });
	});

	it("commits only with a save that holds the change", () => {
		const storage = new MemoryStorage();
		const service = PlayerDataService.withStorage(storage);
		service.load(1);
		const recorded = (saved: { purchaseIds: string[] }) => saved.purchaseIds.includes("a");
		storage.failSaves = true;
		expect(service.commit(1, (saved) => ({ ...saved, purchaseIds: ["a"] }), recorded)).toBe(false);
		storage.failSaves = false;
		expect(service.commit(1, (saved) => saved, recorded)).toBe(true);
		expect(storage.saved.get(1)?.purchaseIds).toEqual(["a"]);
	});

	it("changes and commits nothing for a player who isn't loaded", () => {
		const service = PlayerDataService.withStorage(new MemoryStorage());
		expect(service.update(1, (data) => data)).toBe(false);
		expect(
			service.commit(
				1,
				(saved) => saved,
				() => true,
			),
		).toBe(false);
	});

	it("kicks a player whose data can't load", () => {
		const storage = new MemoryStorage();
		storage.failLoads = true;
		const player = fakePlayer(1);
		PlayerDataService.withStorage(storage).join(player);
		expect(player.kicked).toBe("Your data couldn't load. Please rejoin.");
	});

	it("lets go of a player's data when another server takes it over", () => {
		const storage = new MemoryStorage();
		const service = PlayerDataService.withStorage(storage);
		service.join(fakePlayer(1));
		storage.takeOver(1);
		expect(service.get(1)).toBeUndefined();
		expect(service.update(1, (data) => data)).toBe(false);
	});
});

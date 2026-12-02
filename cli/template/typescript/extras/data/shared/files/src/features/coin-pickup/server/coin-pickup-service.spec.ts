import { afterEach, beforeEach, describe, expect, it, jest } from "@rbxts/jest-globals";
import { type CoinsService } from "../../../game/coins/server/coins-service";
import { CoinPickupService, PICKUP_COINS } from "./coin-pickup-service";

const fakePlayer = () => new Instance("Folder") as unknown as Player;

/** Coins that record what each player earns, and refuse players in `notLoaded`. */
function fakeCoins(...notLoaded: Player[]) {
	const earned = new Map<Player, number>();
	const coins = {
		earn(player: Player, amount: number) {
			if (notLoaded.includes(player)) return false;
			earned.set(player, (earned.get(player) ?? 0) + amount);
			return true;
		},
	} as unknown as CoinsService;
	return { coins, earned };
}

describe("CoinPickupService", () => {
	let coin: Part;

	beforeEach(() => {
		jest.useFakeTimers();
		coin = new Instance("Part");
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it("gives the player its coins and hides it", () => {
		const { coins, earned } = fakeCoins();
		const player = fakePlayer();
		expect(new CoinPickupService(coins).collect(coin, player)).toBe(true);
		expect(earned.get(player)).toBe(PICKUP_COINS);
		expect(coin.Transparency).toBe(1);
	});

	it("gives nothing while it is gone, and respawns after 5 seconds", () => {
		const { coins, earned } = fakeCoins();
		const service = new CoinPickupService(coins);
		const [first, second] = [fakePlayer(), fakePlayer()];
		service.collect(coin, first);
		expect(service.collect(coin, second)).toBe(false);
		jest.advanceTimersByTime(4900);
		expect(service.collect(coin, second)).toBe(false);
		jest.advanceTimersByTime(200);
		expect(coin.Transparency).toBe(0);
		expect(service.collect(coin, second)).toBe(true);
		expect(earned.get(second)).toBe(PICKUP_COINS);
	});

	it("stays for a player whose data hasn't loaded", () => {
		const player = fakePlayer();
		const { coins } = fakeCoins(player);
		expect(new CoinPickupService(coins).collect(coin, player)).toBe(false);
		expect(coin.Transparency).toBe(0);
	});

	it("shows a taken coin again when it loses its tag", () => {
		const { coins } = fakeCoins();
		const service = new CoinPickupService(coins);
		service.watch(coin);
		service.collect(coin, fakePlayer());
		service.unwatch(coin);
		expect(coin.Transparency).toBe(0);
	});
});

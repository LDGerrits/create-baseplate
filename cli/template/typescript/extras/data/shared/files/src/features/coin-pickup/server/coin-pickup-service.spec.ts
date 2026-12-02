import { afterEach, beforeEach, describe, expect, it, jest } from "@rbxts/jest-globals";
import { fakePlayer, testGame } from "../../../game/testing/server/test-game";
import { CoinPickupService, PICKUP_COINS } from "./coin-pickup-service";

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
		const { coins, playerData, join } = testGame();
		expect(new CoinPickupService(coins).collect(coin, join(1))).toBe(true);
		expect(playerData.get(1)?.coins).toBe(PICKUP_COINS);
		expect(coin.Transparency).toBe(1);
	});

	it("gives nothing while it is gone, and respawns after 5 seconds", () => {
		const { coins, playerData, join } = testGame();
		const service = new CoinPickupService(coins);
		const [first, second] = [join(1), join(2)];
		service.collect(coin, first);
		expect(service.collect(coin, second)).toBe(false);
		jest.advanceTimersByTime(4900);
		expect(service.collect(coin, second)).toBe(false);
		jest.advanceTimersByTime(200);
		expect(coin.Transparency).toBe(0);
		expect(service.collect(coin, second)).toBe(true);
		expect(playerData.get(2)?.coins).toBe(PICKUP_COINS);
	});

	it("stays for a player whose data hasn't loaded", () => {
		const { coins } = testGame();
		expect(new CoinPickupService(coins).collect(coin, fakePlayer(1))).toBe(false);
		expect(coin.Transparency).toBe(0);
	});

	it("shows a taken coin again when it loses its tag", () => {
		const { coins, join } = testGame();
		const service = new CoinPickupService(coins);
		service.watch(coin);
		service.collect(coin, join(1));
		service.unwatch(coin);
		expect(coin.Transparency).toBe(0);
	});
});

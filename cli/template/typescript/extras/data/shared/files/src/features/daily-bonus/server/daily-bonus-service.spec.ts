import { describe, expect, it } from "@rbxts/jest-globals";
import { CoinsService } from "../../../game/coins/server/coins-service";
import { MemoryStorage } from "../../../game/player-data/server/memory-storage";
import { PlayerDataService } from "../../../game/player-data/server/player-data-service";
import { GamePassService } from "../../../game/purchases/server/game-pass-service";
import { PurchaseService } from "../../../game/purchases/server/purchase-service";
import { DAILY_BONUS_COINS, DAY } from "../shared/daily-bonus";
import { DailyBonusService } from "./daily-bonus-service";

// A Player can't be made in a spec.
const player = { UserId: 1 } as unknown as Player;

/** The bonus over player data in memory, with player 1 loaded. */
function setUp() {
	const playerData = PlayerDataService.withStorage(new MemoryStorage());
	playerData.load(1);
	const coins = new CoinsService(playerData, new PurchaseService(playerData), new GamePassService());
	return { playerData, bonus: new DailyBonusService(playerData, coins) };
}

describe("DailyBonusService", () => {
	it("gives the bonus once, then not again until a day has passed", () => {
		const { playerData, bonus } = setUp();
		expect(bonus.claim(player, 1000)).toBe(true);
		expect(playerData.get(1)?.coins).toBe(DAILY_BONUS_COINS);
		expect(bonus.claim(player, 1000 + DAY - 1)).toBe(false);
		expect(playerData.get(1)?.coins).toBe(DAILY_BONUS_COINS);
		expect(bonus.claim(player, 1000 + DAY)).toBe(true);
		expect(playerData.get(1)?.coins).toBe(DAILY_BONUS_COINS * 2);
	});

	it("saves when it was claimed, so another server sees it", () => {
		const { playerData, bonus } = setUp();
		bonus.claim(player, 5000);
		expect(playerData.get(1)?.lastDailyBonus).toBe(5000);
	});

	it("gives nothing to a player whose data isn't loaded", () => {
		const { bonus } = setUp();
		expect(bonus.claim({ UserId: 2 } as unknown as Player, 1000)).toBe(false);
	});
});

import { describe, expect, it } from "@rbxts/jest-globals";
import { fakePlayer, testGame } from "../../../game/testing/server/test-game";
import { DAILY_BONUS_COINS, DAY } from "../shared/daily-bonus";
import { DailyBonusService } from "./daily-bonus-service";

/** The bonus in a game with player 1 in it. */
function setUp() {
	const server = testGame();
	const player = server.join(1);
	return { ...server, player, bonus: new DailyBonusService(server.playerData, server.coins) };
}

describe("DailyBonusService", () => {
	it("gives the bonus once, then not again until a day has passed", () => {
		const { playerData, bonus, player } = setUp();
		expect(bonus.claim(player, 1000)).toBe(true);
		expect(playerData.get(1)?.coins).toBe(DAILY_BONUS_COINS);
		expect(bonus.claim(player, 1000 + DAY - 1)).toBe(false);
		expect(playerData.get(1)?.coins).toBe(DAILY_BONUS_COINS);
		expect(bonus.claim(player, 1000 + DAY)).toBe(true);
		expect(playerData.get(1)?.coins).toBe(DAILY_BONUS_COINS * 2);
	});

	it("saves when it was claimed, so another server sees it", () => {
		const { playerData, bonus, player } = setUp();
		bonus.claim(player, 5000);
		expect(playerData.get(1)?.lastDailyBonus).toBe(5000);
	});

	it("gives nothing to a player whose data isn't loaded", () => {
		expect(setUp().bonus.claim(fakePlayer(2), 1000)).toBe(false);
	});
});

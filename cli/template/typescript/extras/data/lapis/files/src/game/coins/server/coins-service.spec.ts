import { beforeAll, describe, expect, it } from "@rbxts/jest-globals";
import { setConfig } from "@rbxts/lapis";
import DataStoreServiceMock from "@rbxts/lapis-mockdatastore";
import { RunService } from "@rbxts/services";
import { PlayerDataService } from "../../player-data/server/player-data-service";
import { GamePassService } from "../../purchases/server/game-pass-service";
import { PurchaseService } from "../../purchases/server/purchase-service";
import { CoinsService } from "./coins-service";

const PACK_PRODUCT = 501;
const VIP_PASS = 502;

let collections = 0;

// A Player can't be made in a spec.
const fakePlayer = (userId: number) => ({ UserId: userId }) as unknown as Player;

/** Coins on their own player data with player 1 loaded, selling the pack, and VIP owned by the players in `vips`. */
async function setUp(...vips: number[]) {
	const playerData = PlayerDataService.withCollection(`Test_Coins_${++collections}`);
	await playerData.load(1);
	const purchases = new PurchaseService(playerData);
	const gamePasses = GamePassService.withPassCheck((userId) => vips.includes(userId));
	const coins = CoinsService.withShop(playerData, purchases, gamePasses, {
		packProductId: PACK_PRODUCT,
		packCoins: 100,
		vipPassId: VIP_PASS,
	});
	coins.onStart();
	const player = fakePlayer(1);
	gamePasses.onPlayerLoaded(player);
	return { playerData, purchases, coins, player };
}

// Lapis moves only while physics runs, which an Open Cloud execution session doesn't do (see the
// player data service's spec); there these skip.
const whileSimulating = RunService.IsRunning() ? describe : describe.skip;

describe("CoinsService", () => {
	beforeAll(() => {
		setConfig({ dataStoreService: new DataStoreServiceMock() });
	});

	whileSimulating("with data loaded", () => {
		it("adds the coins a player earns to their saved data", async () => {
			const { playerData, coins, player } = await setUp();
			expect(coins.earn(player, 10)).toBe(true);
			expect(playerData.get(1)?.coins).toBe(10);
		});

		it("doubles them with VIP", async () => {
			const { playerData, coins, player } = await setUp(1);
			coins.earn(player, 10);
			expect(playerData.get(1)?.coins).toBe(20);
		});

		it("sells the coin pack", async () => {
			const { playerData, purchases } = await setUp();
			const receipt = { PlayerId: 1, ProductId: PACK_PRODUCT, PurchaseId: "a" } as ReceiptInfo;
			expect(await purchases.processReceipt(receipt)).toBe(Enum.ProductPurchaseDecision.PurchaseGranted);
			expect(playerData.get(1)?.coins).toBe(100);
		});
	});

	it("gives nothing to a player whose data isn't loaded", () => {
		const playerData = PlayerDataService.withCollection(`Test_Coins_${++collections}`);
		const coins = new CoinsService(playerData, new PurchaseService(playerData), new GamePassService());
		expect(coins.earn(fakePlayer(2), 10)).toBe(false);
	});
});

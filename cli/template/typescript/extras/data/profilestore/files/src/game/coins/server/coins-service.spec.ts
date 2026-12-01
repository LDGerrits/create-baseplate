import { describe, expect, it } from "@rbxts/jest-globals";
import ProfileStore from "@rbxts/profile-store";
import { PlayerDataService } from "../../player-data/server/player-data-service";
import { DEFAULT_PLAYER_DATA } from "../../player-data/shared/player-data";
import { GamePassService } from "../../purchases/server/game-pass-service";
import { PurchaseService } from "../../purchases/server/purchase-service";
import { CoinsService } from "./coins-service";

const PACK_PRODUCT = 501;
const VIP_PASS = 502;

let stores = 0;
const newPlayerData = () =>
	PlayerDataService.withStore(ProfileStore.New(`Test_Coins_${++stores}`, DEFAULT_PLAYER_DATA).Mock);

// A Player can't be made in a spec.
const fakePlayer = (userId: number) => ({ UserId: userId }) as unknown as Player;

/** Coins on their own player data with player 1 loaded, selling the pack, and VIP owned by the players in `vips`. */
function setUp(...vips: number[]) {
	const playerData = newPlayerData();
	playerData.load(1);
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

describe("CoinsService", () => {
	it("adds the coins a player earns to their saved data", () => {
		const { playerData, coins, player } = setUp();
		expect(coins.earn(player, 10)).toBe(true);
		expect(playerData.get(1)?.coins).toBe(10);
	});

	it("doubles them with VIP", () => {
		const { playerData, coins, player } = setUp(1);
		coins.earn(player, 10);
		expect(playerData.get(1)?.coins).toBe(20);
	});

	it("sells the coin pack", () => {
		const { playerData, purchases } = setUp();
		const receipt = { PlayerId: 1, ProductId: PACK_PRODUCT, PurchaseId: "a" } as ReceiptInfo;
		expect(purchases.processReceipt(receipt)).toBe(Enum.ProductPurchaseDecision.PurchaseGranted);
		expect(playerData.get(1)?.coins).toBe(100);
	});

	it("gives nothing to a player whose data isn't loaded", () => {
		const playerData = newPlayerData();
		const coins = new CoinsService(playerData, new PurchaseService(playerData), new GamePassService());
		expect(coins.earn(fakePlayer(2), 10)).toBe(false);
	});
});

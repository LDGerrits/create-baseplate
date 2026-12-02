import { describe, expect, it } from "@rbxts/jest-globals";
import { fakePlayer, testGame } from "../../testing/server/test-game";

const PACK_PRODUCT = 501;
const VIP_PASS = 502;
const shop = { packProductId: PACK_PRODUCT, packCoins: 100, vipPassId: VIP_PASS };

describe("CoinsService", () => {
	it("adds the coins a player earns to their saved data", () => {
		const { coins, playerData, join } = testGame({ shop });
		expect(coins.earn(join(1), 10)).toBe(true);
		expect(playerData.get(1)?.coins).toBe(10);
	});

	it("doubles what a VIP earns, but not what they're granted", () => {
		const { coins, playerData, join } = testGame({ shop, passOwners: [1] });
		const player = join(1);
		coins.earn(player, 10);
		expect(playerData.get(1)?.coins).toBe(20);
		coins.grant(player, 5);
		expect(playerData.get(1)?.coins).toBe(25);
	});

	it("sells the coin pack", () => {
		const { purchases, playerData, join } = testGame({ shop });
		join(1);
		const receipt = { PlayerId: 1, ProductId: PACK_PRODUCT, PurchaseId: "a" } as ReceiptInfo;
		expect(purchases.processReceipt(receipt)).toBe(Enum.ProductPurchaseDecision.PurchaseGranted);
		expect(playerData.get(1)?.coins).toBe(100);
	});

	it("sells nothing until the game's IDs are set", () => {
		const { purchases, join } = testGame();
		join(1);
		const receipt = { PlayerId: 1, ProductId: PACK_PRODUCT, PurchaseId: "a" } as ReceiptInfo;
		expect(purchases.processReceipt(receipt)).toBe(Enum.ProductPurchaseDecision.NotProcessedYet);
	});

	it("gives nothing to a player whose data isn't loaded", () => {
		expect(testGame().coins.earn(fakePlayer(2), 10)).toBe(false);
	});
});

import { describe, expect, it } from "@rbxts/jest-globals";
import ProfileStore from "@rbxts/profile-store";
import { PlayerDataService } from "../../player-data/server/player-data-service";
import { DEFAULT_PLAYER_DATA } from "../../player-data/shared/player-data";
import { KEPT_PURCHASE_IDS, PurchaseService } from "./purchase-service";

const COINS_PRODUCT = 1001;
const { NotProcessedYet, PurchaseGranted } = Enum.ProductPurchaseDecision;

let stores = 0;

/** A purchase service over a player data service on its own mock store, with player 1 loaded. */
function setUp() {
	const playerData = PlayerDataService.withStore(
		ProfileStore.New(`Test_Purchases_${++stores}`, DEFAULT_PLAYER_DATA).Mock,
	);
	playerData.load(1);
	const purchases = new PurchaseService(playerData);
	purchases.register(COINS_PRODUCT, (data) => ({ ...data, coins: data.coins + 100 }));
	return { playerData, purchases };
}

const receipt = (purchaseId: string, productId = COINS_PRODUCT, userId = 1) =>
	({ PlayerId: userId, ProductId: productId, PurchaseId: purchaseId }) as ReceiptInfo;

describe("PurchaseService", () => {
	it("grants a purchase and records it", () => {
		const { playerData, purchases } = setUp();
		expect(purchases.processReceipt(receipt("a"))).toBe(PurchaseGranted);
		expect(playerData.get(1)?.coins).toBe(100);
		expect(playerData.get(1)?.purchaseIds).toEqual(["a"]);
	});

	it("grants a receipt offered again only once, and says it is granted", () => {
		const { playerData, purchases } = setUp();
		purchases.processReceipt(receipt("a"));
		expect(purchases.processReceipt(receipt("a"))).toBe(PurchaseGranted);
		expect(playerData.get(1)?.coins).toBe(100);
		expect(playerData.get(1)?.purchaseIds).toEqual(["a"]);
	});

	it("waits with a product nothing registered", () => {
		const { playerData, purchases } = setUp();
		expect(purchases.processReceipt(receipt("a", 2002))).toBe(NotProcessedYet);
		expect(playerData.get(1)).toEqual(DEFAULT_PLAYER_DATA);
	});

	it("waits with a player whose data isn't loaded", () => {
		const { playerData, purchases } = setUp();
		expect(purchases.processReceipt(receipt("a", COINS_PRODUCT, 2))).toBe(NotProcessedYet);
		expect(playerData.get(2)).toBeUndefined();
	});

	it("changes nothing and waits when a grant fails", () => {
		const { playerData, purchases } = setUp();
		purchases.register(3003, () => error("out of stock"));
		expect(purchases.processReceipt(receipt("a", 3003))).toBe(NotProcessedYet);
		expect(playerData.get(1)).toEqual(DEFAULT_PLAYER_DATA);
	});

	it("keeps only the latest purchase IDs", () => {
		const { playerData, purchases } = setUp();
		for (const i of $range(1, KEPT_PURCHASE_IDS + 1)) purchases.processReceipt(receipt(`purchase ${i}`));
		const purchaseIds = playerData.get(1)?.purchaseIds ?? [];
		expect(purchaseIds.size()).toBe(KEPT_PURCHASE_IDS);
		expect(purchaseIds[0]).toBe("purchase 2");
		expect(purchaseIds[KEPT_PURCHASE_IDS - 1]).toBe(`purchase ${KEPT_PURCHASE_IDS + 1}`);
	});

	it("refuses a product registered twice", () => {
		const { purchases } = setUp();
		expect(() => {
			purchases.register(COINS_PRODUCT, (data) => data);
		}).toThrow();
	});
});

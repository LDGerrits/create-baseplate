import { describe, expect, it } from "@rbxts/jest-globals";
import { MemoryStorage } from "../../player-data/server/memory-storage";
import { PlayerDataService } from "../../player-data/server/player-data-service";
import { DEFAULT_PLAYER_DATA } from "../../player-data/shared/player-data";
import { KEPT_PURCHASE_IDS, PurchaseService } from "./purchase-service";

const COINS_PRODUCT = 1001;
const { NotProcessedYet, PurchaseGranted } = Enum.ProductPurchaseDecision;

/** A purchase service over player data in memory, with player 1 loaded and a product that gives 100 coins. */
function setUp() {
	const storage = new MemoryStorage();
	const playerData = PlayerDataService.withStorage(storage);
	playerData.load(1);
	const purchases = new PurchaseService(playerData);
	purchases.register(COINS_PRODUCT, (data) => ({ ...data, coins: data.coins + 100 }));
	const purchaseIds = () => storage.saved.get(1)?.purchaseIds ?? [];
	return { storage, playerData, purchases, purchaseIds };
}

const receipt = (purchaseId: string, productId = COINS_PRODUCT, userId = 1) =>
	({ PlayerId: userId, ProductId: productId, PurchaseId: purchaseId }) as ReceiptInfo;

describe("PurchaseService", () => {
	it("grants a purchase, and says so once a save holds it", () => {
		const { playerData, purchases, purchaseIds } = setUp();
		expect(purchases.processReceipt(receipt("a"))).toBe(PurchaseGranted);
		expect(playerData.get(1)).toEqual({ ...DEFAULT_PLAYER_DATA, coins: 100 });
		expect(purchaseIds()).toEqual(["a"]);
	});

	it("grants a receipt offered again only once, and says it is granted", () => {
		const { playerData, purchases, purchaseIds } = setUp();
		purchases.processReceipt(receipt("a"));
		expect(purchases.processReceipt(receipt("a"))).toBe(PurchaseGranted);
		expect(playerData.get(1)?.coins).toBe(100);
		expect(purchaseIds()).toEqual(["a"]);
	});

	it("waits when the save fails, and grants once when Roblox offers it again", () => {
		const { storage, playerData, purchases } = setUp();
		storage.failSaves = true;
		expect(purchases.processReceipt(receipt("a"))).toBe(NotProcessedYet);
		storage.failSaves = false;
		expect(purchases.processReceipt(receipt("a"))).toBe(PurchaseGranted);
		expect(playerData.get(1)?.coins).toBe(100);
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
		const { playerData, purchases, purchaseIds } = setUp();
		purchases.register(3003, () => error("out of stock"));
		expect(purchases.processReceipt(receipt("a", 3003))).toBe(NotProcessedYet);
		expect(playerData.get(1)).toEqual(DEFAULT_PLAYER_DATA);
		expect(purchaseIds()).toEqual([]);
	});

	it("keeps only the latest purchase IDs", () => {
		const { purchases, purchaseIds } = setUp();
		for (const i of $range(1, KEPT_PURCHASE_IDS + 1)) purchases.processReceipt(receipt(`purchase ${i}`));
		expect(purchaseIds().size()).toBe(KEPT_PURCHASE_IDS);
		expect(purchaseIds()[0]).toBe("purchase 2");
		expect(purchaseIds()[KEPT_PURCHASE_IDS - 1]).toBe(`purchase ${KEPT_PURCHASE_IDS + 1}`);
	});

	it("refuses a product registered twice", () => {
		const { purchases } = setUp();
		expect(() => {
			purchases.register(COINS_PRODUCT, (data) => data);
		}).toThrow();
	});
});

import { type OnStart, Service } from "@flamework/core";
import { MarketplaceService } from "@rbxts/services";
import { type PlayerDataService } from "../../player-data/server/player-data-service";
import type { PlayerData } from "../../player-data/shared/player-data";

/** How many of a player's latest purchase IDs their data keeps, to know a receipt Roblox offers again. */
export const KEPT_PURCHASE_IDS = 50;

/** What a developer product gives: a changed copy of the buyer's saved data. */
export type Grant = (data: Readonly<PlayerData>) => PlayerData;

const { NotProcessedYet, PurchaseGranted } = Enum.ProductPurchaseDecision;

/** The game's one `ProcessReceipt`: features register what each of their developer products grants. */
@Service()
export class PurchaseService implements OnStart {
	private readonly grants = new Map<number, Grant>();

	constructor(private readonly playerData: PlayerDataService) {}

	onStart() {
		MarketplaceService.ProcessReceipt = (receipt) => this.processReceipt(receipt);
	}

	/** Grants `productId` with `grant` from now on. A product is registered once. */
	register(productId: number, grant: Grant) {
		if (this.grants.has(productId)) error(`Developer product ${productId} is already registered`, 2);
		this.grants.set(productId, grant);
	}

	/**
	 * Grants a purchase once, and says it is granted only once a save holds it. Until then Roblox
	 * offers the receipt again, in this server or the player's next.
	 */
	processReceipt(receipt: ReceiptInfo): Enum.ProductPurchaseDecision {
		const { PlayerId: userId, ProductId: productId, PurchaseId: purchaseId } = receipt;
		const data = this.playerData.get(userId);
		if (data === undefined) return NotProcessedYet;
		const grant = this.grants.get(productId);
		if (grant === undefined) {
			warn(`No grant is registered for developer product ${productId}, so its purchase waits until one is`);
			return NotProcessedYet;
		}
		if (!data.purchaseIds.includes(purchaseId)) {
			const [granted, reason] = pcall(() =>
				this.playerData.update(userId, (current) => withPurchase(grant(current), purchaseId)),
			);
			if (!granted) {
				warn(`Developer product ${productId} wasn't granted to player ${userId}: ${tostring(reason)}`);
				return NotProcessedYet;
			}
		}
		const saved = this.playerData.save(userId, (saved) => saved.purchaseIds.includes(purchaseId));
		return saved ? PurchaseGranted : NotProcessedYet;
	}
}

function withPurchase(data: PlayerData, purchaseId: string): PlayerData {
	const purchaseIds = [...data.purchaseIds, purchaseId];
	while (purchaseIds.size() > KEPT_PURCHASE_IDS) purchaseIds.shift();
	return { ...data, purchaseIds };
}

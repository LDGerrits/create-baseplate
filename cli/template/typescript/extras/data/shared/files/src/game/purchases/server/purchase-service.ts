import { type OnStart, Service } from "@flamework/core";
import { MarketplaceService } from "@rbxts/services";
import { type PlayerDataService } from "../../player-data/server/player-data-service";
import type { SavedPlayerData } from "../../player-data/server/saved-player-data";
import type { PlayerData } from "../../player-data/shared/player-data";

/** How many of a player's latest purchase IDs their data keeps, to know a receipt Roblox offers again. */
export const KEPT_PURCHASE_IDS = 50;

/** What a developer product gives: a changed copy of the buyer's data. */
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
	 * Grants a purchase once, and says it is granted only once a save that holds it has completed; it
	 * yields while that save runs. Until then Roblox offers the receipt again, in this server or the
	 * player's next.
	 */
	processReceipt(receipt: ReceiptInfo): Enum.ProductPurchaseDecision {
		const { PlayerId: userId, ProductId: productId, PurchaseId: purchaseId } = receipt;
		const grant = this.grants.get(productId);
		if (grant === undefined) {
			warn(`No grant is registered for developer product ${productId}, so its purchase waits until one is`);
			return NotProcessedYet;
		}
		const recorded = (saved: Readonly<SavedPlayerData>) => saved.purchaseIds.includes(purchaseId);
		const [ok, committed] = pcall(() =>
			this.playerData.commit(
				userId,
				(saved) => (recorded(saved) ? saved : withPurchase({ ...saved, ...grant(saved) }, purchaseId)),
				recorded,
			),
		);
		if (!ok) {
			warn(`Developer product ${productId} wasn't granted to player ${userId}: ${tostring(committed)}`);
			return NotProcessedYet;
		}
		return committed ? PurchaseGranted : NotProcessedYet;
	}
}

function withPurchase(saved: SavedPlayerData, purchaseId: string): SavedPlayerData {
	const purchaseIds = [...saved.purchaseIds, purchaseId];
	while (purchaseIds.size() > KEPT_PURCHASE_IDS) purchaseIds.shift();
	return { ...saved, purchaseIds };
}

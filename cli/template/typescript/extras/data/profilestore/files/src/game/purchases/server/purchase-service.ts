import { type OnStart, Service } from "@flamework/core";
import { MarketplaceService, Players } from "@rbxts/services";
import { type OnPlayerLoaded, type PlayerDataService } from "../../player-data/server/player-data-service";
import type { PlayerData } from "../../player-data/shared/player-data";

/** How many of a player's latest purchase IDs their data keeps, to know a receipt Roblox offers again. */
export const KEPT_PURCHASE_IDS = 50;

/** What a developer product gives: a changed copy of the buyer's saved data. */
export type Grant = (data: Readonly<PlayerData>) => PlayerData;

const { NotProcessedYet, PurchaseGranted } = Enum.ProductPurchaseDecision;

/** Whether Roblox says the user owns the game pass. It yields, and can fail; a failure counts as not owned. */
type PassCheck = (userId: number, passId: number) => boolean;

const ownsOnRoblox: PassCheck = (userId, passId) => {
	// The types ask for a `User`, Roblox's newer user value; a player's UserId is what the call takes.
	const user = userId as unknown as User;
	const [ok, owns] = pcall(() => MarketplaceService.UserOwnsGamePassAsync(user, passId));
	if (!ok) warn(`Couldn't check whether player ${userId} owns game pass ${passId}: ${tostring(owns)}`);
	return ok && owns;
};

/**
 * The game's one `ProcessReceipt`, and its game passes: features register what each of their developer
 * products grants, and what each game pass does for a player who owns it.
 */
@Service()
export class PurchaseService implements OnStart, OnPlayerLoaded {
	private readonly grants = new Map<number, Grant>();
	private readonly passes = new Map<number, (player: Player) => void>();
	private readonly loadedPlayers = new Set<Player>();
	private readonly ownedPasses = new Map<Player, Set<number>>();
	private passCheck: PassCheck = ownsOnRoblox;

	constructor(private readonly playerData: PlayerDataService) {}

	/** A service that asks `ownsPass` instead of Roblox whether a player owns a game pass, for specs. */
	static withPassCheck(playerData: PlayerDataService, ownsPass: PassCheck) {
		const service = new PurchaseService(playerData);
		service.passCheck = ownsPass;
		return service;
	}

	onStart() {
		MarketplaceService.PromptGamePassPurchaseFinished.Connect((player, passId, purchased) => {
			if (purchased) this.grantPass(player, passId);
		});
		Players.PlayerRemoving.Connect((player) => {
			this.loadedPlayers.delete(player);
			this.ownedPasses.delete(player);
		});
		MarketplaceService.ProcessReceipt = (receipt) => this.processReceipt(receipt);
	}

	/** Grants `productId` with `grant` from now on. A product is registered once. */
	register(productId: number, grant: Grant) {
		if (this.grants.has(productId)) error(`Developer product ${productId} is already registered`, 2);
		this.grants.set(productId, grant);
	}

	/**
	 * Runs `onOwned` for each player who owns game pass `passId`: once their data has loaded (Roblox is
	 * asked then), and as soon as one buys it in the game. Keep what it gives out of saved data: owning
	 * the pass is the record, so it is given again in each server. A pass is registered once.
	 */
	registerPass(passId: number, onOwned: (player: Player) => void) {
		if (this.passes.has(passId)) error(`Game pass ${passId} is already registered`, 2);
		this.passes.set(passId, onOwned);
		for (const player of this.loadedPlayers)
			task.spawn(() => {
				this.checkPass(player, passId);
			});
	}

	/** Whether the player owns the game pass, as this server knows it: checked when they loaded, or bought here. */
	ownsPass(player: Player, passId: number): boolean {
		return this.ownedPasses.get(player)?.has(passId) ?? false;
	}

	onPlayerLoaded(player: Player) {
		this.loadedPlayers.add(player);
		for (const [passId] of this.passes)
			task.spawn(() => {
				this.checkPass(player, passId);
			});
	}

	/** Records that the player owns the pass and runs its handler, once per player and pass. */
	grantPass(player: Player, passId: number) {
		const owned = this.ownedPasses.get(player) ?? new Set<number>();
		if (owned.has(passId)) return;
		owned.add(passId);
		this.ownedPasses.set(player, owned);
		this.passes.get(passId)?.(player);
	}

	private checkPass(player: Player, passId: number) {
		if (this.passCheck(player.UserId, passId)) this.grantPass(player, passId);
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

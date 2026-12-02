import { type OnStart, Service } from "@flamework/core";
import { type PlayerDataService } from "../../player-data/server/player-data-service";
import { type GamePassService } from "../../purchases/server/game-pass-service";
import { type PurchaseService } from "../../purchases/server/purchase-service";
import { COIN_SHOP, type CoinShop } from "../shared/coins";

/** The game's coins: what players earn in play, and what they buy. They live in each player's saved data. */
@Service()
export class CoinsService implements OnStart {
	private shop: CoinShop = COIN_SHOP;

	constructor(
		private readonly playerData: PlayerDataService,
		private readonly purchases: PurchaseService,
		private readonly gamePasses: GamePassService,
	) {}

	/** A service that sells what `shop` lists instead of the game's `COIN_SHOP`, for specs. */
	static withShop(playerData: PlayerDataService, purchases: PurchaseService, gamePasses: GamePassService, shop: CoinShop) {
		const service = new CoinsService(playerData, purchases, gamePasses);
		service.shop = shop;
		return service;
	}

	onStart() {
		const { packProductId, packCoins, vipPassId } = this.shop;
		if (packProductId !== undefined) {
			this.purchases.register(packProductId, (data) => ({ ...data, coins: data.coins + packCoins }));
		}
		// Owning VIP changes what `earn` gives, so the pass needs nothing done when it is granted.
		if (vipPassId !== undefined) this.gamePasses.register(vipPassId, () => {});
	}

	/**
	 * Adds coins the player earned in play to their saved data, doubled with VIP once Roblox has said
	 * they own it (asked when their data loads). False when their data isn't loaded.
	 */
	earn(player: Player, amount: number): boolean {
		const { vipPassId } = this.shop;
		const vip = vipPassId !== undefined && this.gamePasses.owns(player, vipPassId);
		const earned = vip ? amount * 2 : amount;
		return this.playerData.update(player.UserId, (data) => ({ ...data, coins: data.coins + earned }));
	}

	/** Gives the player coins as a reward, such as a daily bonus, as they are: VIP doesn't double them. False when their data isn't loaded. */
	grant(player: Player, amount: number): boolean {
		return this.playerData.update(player.UserId, (data) => ({ ...data, coins: data.coins + amount }));
	}
}

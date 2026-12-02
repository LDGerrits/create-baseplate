/**
 * What the game sells around coins. Until your own IDs from the Creator Dashboard are here, nothing is
 * on sale and the HUD shows no buy button.
 */
export interface CoinShop {
	/** The developer product that sells `packCoins` coins. */
	readonly packProductId?: number;
	readonly packCoins: number;
	/** The game pass that doubles the coins its owners earn. */
	readonly vipPassId?: number;
}

export const COIN_SHOP: CoinShop = { packCoins: 100 };

import { CoinsService } from "../../coins/server/coins-service";
import type { CoinShop } from "../../coins/shared/coins";
import { MemoryStorage } from "../../player-data/server/memory-storage";
import { PlayerDataService } from "../../player-data/server/player-data-service";
import { GamePassService } from "../../purchases/server/game-pass-service";
import { PurchaseService } from "../../purchases/server/purchase-service";

/** A stand-in for a Player, which a spec can't make: its user ID, and the message it was kicked with. */
export type FakePlayer = Player & { readonly kicked: string | undefined };

/** A player who is in the game, for specs. */
export function fakePlayer(userId: number): FakePlayer {
	const player = {
		UserId: userId,
		Parent: game as Instance | undefined,
		kicked: undefined as string | undefined,
		Kick(message: string) {
			player.kicked = message;
		},
	};
	return player as unknown as FakePlayer;
}

export interface TestGameOptions {
	/** The players, by user ID, who own every game pass. */
	passOwners?: number[];
	/** What the coins sell; nothing, as in a new game, unless given. */
	shop?: CoinShop;
}

/**
 * The game's server systems, wired to each other as Flamework wires them, over player data kept in
 * memory: a spec builds on this instead of constructing each service, so a new dependency between
 * them changes this file, not every spec. Add a system here when you add one to `game/`.
 */
export function testGame({ passOwners = [], shop = { packCoins: 100 } }: TestGameOptions = {}) {
	const storage = new MemoryStorage();
	const playerData = PlayerDataService.withStorage(storage);
	const purchases = new PurchaseService(playerData);
	const gamePasses = GamePassService.withPassCheck((userId) => passOwners.includes(userId));
	const coins = CoinsService.withShop(playerData, purchases, gamePasses, shop);
	// What Flamework does as the game starts: services register with each other, and those that
	// implement OnPlayerLoaded hear each player who loads.
	coins.onStart();
	playerData.addListener(gamePasses);
	return {
		storage,
		playerData,
		purchases,
		gamePasses,
		coins,
		/**
		 * A player who joins: their data loads, and every system hears them, as in a server. An arrow
		 * function, not a method, so a spec can take it out of the game: `const { join } = testGame()`.
		 */
		join: (userId: number): FakePlayer => {
			const player = fakePlayer(userId);
			playerData.join(player);
			return player;
		},
	};
}

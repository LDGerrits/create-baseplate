import { DEFAULT_PLAYER_DATA, type PlayerData } from "../shared/player-data";

/**
 * What is saved for a player: their `PlayerData`, and beside it the server's own bookkeeping, which
 * their client never gets.
 */
export interface SavedPlayerData extends PlayerData {
	/** The latest developer product purchases granted, oldest first, so a receipt Roblox offers again isn't granted twice. */
	purchaseIds: string[];
}

export const DEFAULT_SAVED_PLAYER_DATA: SavedPlayerData = { ...DEFAULT_PLAYER_DATA, purchaseIds: [] };

/** The part of the saved data the player's client gets. */
export function clientCopy(saved: Readonly<SavedPlayerData>): PlayerData {
	const data: Partial<SavedPlayerData> = { ...saved };
	delete data.purchaseIds;
	return data as PlayerData;
}

export interface PlayerData {
	coins: number;
	/** The latest developer product purchases granted, oldest first, so a receipt Roblox offers again isn't granted twice. */
	purchaseIds: string[];
}

export const DEFAULT_PLAYER_DATA: PlayerData = {
	coins: 0,
	purchaseIds: [],
};

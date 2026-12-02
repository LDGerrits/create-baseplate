/** A player's saved data as the game uses it, and as their client gets a copy of it. */
export interface PlayerData {
	coins: number;
	/** When the player last claimed the daily bonus, in `os.time()` seconds; 0 for never. */
	lastDailyBonus: number;
}

export const DEFAULT_PLAYER_DATA: PlayerData = {
	coins: 0,
	lastDailyBonus: 0,
};

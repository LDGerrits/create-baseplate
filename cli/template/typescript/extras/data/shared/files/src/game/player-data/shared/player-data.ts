/** A player's saved data as the game uses it, and as their client gets a copy of it. */
export interface PlayerData {
	coins: number;
}

export const DEFAULT_PLAYER_DATA: PlayerData = {
	coins: 0,
};

import { t } from "@rbxts/t";

export interface PlayerData {
	readonly coins: number;
}

export const DEFAULT_PLAYER_DATA: PlayerData = { coins: 0 };

export const isPlayerData: t.check<PlayerData> = t.strictInterface({ coins: t.number });

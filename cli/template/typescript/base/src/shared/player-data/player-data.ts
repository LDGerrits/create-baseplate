import type { CollectionOptions } from "@rbxts/lapis";
import { t } from "@rbxts/t";

export interface PlayerData {
	readonly coins: number;
}

export const DEFAULT_PLAYER_DATA: PlayerData = { coins: 0 };

export const isPlayerData: t.check<PlayerData> = t.strictInterface({ coins: t.number });

export const PLAYER_DATA_COLLECTION: CollectionOptions<PlayerData> = {
	defaultData: DEFAULT_PLAYER_DATA,
	validate: isPlayerData,
};

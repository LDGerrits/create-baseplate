import { createProducer } from "@rbxts/reflex";
import type { PlayerData } from "../shared/player-data";

export interface PlayerDataState {
	/** The player's own saved data as the server last sent it; undefined until the first copy arrives. */
	readonly data: Readonly<PlayerData> | undefined;
}

const initialState: PlayerDataState = { data: undefined };

export const playerDataSlice = createProducer(initialState, {
	setPlayerData: (state, data: Readonly<PlayerData>): PlayerDataState => ({ ...state, data }),
});

export const selectPlayerData = (state: { readonly playerData: PlayerDataState }) => state.playerData.data;

export const selectCoins = (state: { readonly playerData: PlayerDataState }) => state.playerData.data?.coins;

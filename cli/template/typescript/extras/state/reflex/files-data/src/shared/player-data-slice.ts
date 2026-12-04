import { createProducer } from "@rbxts/reflex";
import type { PlayerData } from "./player-data";

export type PlayerDataState = { readonly [name: string]: PlayerData | undefined };

const initialState: PlayerDataState = {};

export const playerDataSlice = createProducer(initialState, {
	loadPlayerData: (state, name: string, data: PlayerData): PlayerDataState => ({ ...state, [name]: data }),
	closePlayerData: (state, name: string): PlayerDataState => ({ ...state, [name]: undefined }),
	addCoins: (state, name: string, amount: number): PlayerDataState => {
		const data = state[name];
		return data ? { ...state, [name]: { ...data, coins: data.coins + amount } } : state;
	},
});

export const selectPlayerData = (name: string) => (state: { playerData: PlayerDataState }) => state.playerData[name];

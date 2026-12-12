import { type BroadcastAction, createProducer } from "@rbxts/reflex";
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

const playerDataActions = new Set<string>();
for (const [name] of pairs(playerDataSlice.getDispatchers())) playerDataActions.add(name);

export const ownPlayerDataAction = (name: string, action: BroadcastAction) =>
	playerDataActions.has(action.name) && action.arguments[0] !== name ? undefined : action;

export const ownPlayerData = (name: string, state: PlayerDataState): PlayerDataState => ({ [name]: state[name] });

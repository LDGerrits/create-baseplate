import { combineProducers, type InferState } from "@rbxts/reflex";
import { playerDataSlice } from "../../player-data/client/player-data-slice";
import { roundSlice } from "../../round/client/round-slice";

export const store = combineProducers({ playerData: playerDataSlice, round: roundSlice });
export type RootState = InferState<typeof store>;

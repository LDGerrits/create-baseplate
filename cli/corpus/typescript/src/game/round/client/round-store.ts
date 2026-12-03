import { combineProducers, type InferState } from "@rbxts/reflex";
import { roundSlice } from "../../round/client/round-slice";

export const store = combineProducers({ round: roundSlice });
export type RootState = InferState<typeof store>;

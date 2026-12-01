import { combineProducers, type InferState } from "@rbxts/reflex";
import { playerDataSlice } from "../../player-data/client/player-data-slice";

/** The client's one store: a slice per game system. A new system's slice is added here. */
export const store = combineProducers({ playerData: playerDataSlice });
export type RootState = InferState<typeof store>;

import { combineProducers } from "@rbxts/reflex";
import { roundSlice } from "../round/round-slice";

export const store = combineProducers({ round: roundSlice });

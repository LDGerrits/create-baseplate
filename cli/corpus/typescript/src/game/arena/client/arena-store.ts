import { combineProducers } from "@rbxts/reflex";
import { roundSlice } from "../../round/client/round-slice";

export const store = combineProducers({ round: roundSlice });

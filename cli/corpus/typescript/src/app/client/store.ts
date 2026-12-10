import { combineProducers, createBroadcastReceiver } from "@rbxts/reflex";
import { RunService } from "@rbxts/services";
import { roundSlice } from "../../round/client/round-slice";
import { slices } from "../shared/slices";
import { StoreNetwork } from "../shared/store-network";

const events = StoreNetwork.createClient({});

const receiver = createBroadcastReceiver({ start: () => events.start.fire() });

events.dispatch.connect((actions) => receiver.dispatch(actions));

export const store = combineProducers({ ...slices, round: roundSlice });
if (RunService.IsRunning()) store.applyMiddleware(receiver.middleware);

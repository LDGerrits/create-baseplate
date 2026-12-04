import { combineProducers, createBroadcastReceiver } from "@rbxts/reflex";
import { slices } from "../shared/slices";
import { StoreNetwork } from "../shared/store-network";

const events = StoreNetwork.createClient({});

const receiver = createBroadcastReceiver({ start: () => events.start.fire() });

events.dispatch.connect((actions) => receiver.dispatch(actions));

export const store = combineProducers(slices);
store.applyMiddleware(receiver.middleware);

import { combineProducers, createBroadcaster } from "@rbxts/reflex";
import { slices } from "../shared/slices";
import { StoreNetwork } from "../shared/store-network";

const events = StoreNetwork.createServer({});

const broadcaster = createBroadcaster({
	producers: slices,
	dispatch: (player, actions) => events.dispatch.fire(player, actions),
});

// trusts-client: starting a player's broadcast again does nothing.
events.start.connect((player) => broadcaster.start(player));

export const store = combineProducers(slices);
store.applyMiddleware(broadcaster.middleware);

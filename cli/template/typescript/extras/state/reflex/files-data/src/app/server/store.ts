import { combineProducers, createBroadcaster } from "@rbxts/reflex";
import { ownPlayerData, ownPlayerDataAction } from "../../player-data/shared/player-data-slice";
import { slices } from "../shared/slices";
import { StoreNetwork } from "../shared/store-network";

const events = StoreNetwork.createServer({});

const broadcaster = createBroadcaster({
	producers: slices,
	dispatch: (player, actions) => events.dispatch.fire(player, actions),
	beforeDispatch: (player, action) => ownPlayerDataAction(player.Name, action),
	beforeHydrate: (player, state) => ({ ...state, playerData: ownPlayerData(player.Name, state.playerData) }),
});

events.start.connect((player) => broadcaster.start(player));

export const store = combineProducers(slices);
store.applyMiddleware(broadcaster.middleware);

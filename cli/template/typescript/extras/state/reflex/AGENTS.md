## State

State the UI shows lives in Reflex, one slice per game system: a producer holding the system's state and the actions that change it, beside the selectors that read it. Where a value goes:

- A slice of the system that owns it: anything a component shows that comes from outside it, such as coins, a reward's cooldown or a round's time left. Controllers put there what the server sends, and keep no state for the UI themselves.
- A component's `useState`: what only that component shows, such as an open panel. Move it to a slice when another component needs it.

<!-- when: data=lapis|profilestore -->
The server and every client hold the same slices, listed in `src/shared/slices.ts`. The server's store (`src/server/store.ts`) is the one to change: its broadcaster sends each action to the clients (of `playerData`, only their own player's), whose stores (`src/client/store.ts`) receive them. The player's saved data is the `playerData` slice, keyed by player name. State the server decides and players see (a round's phase, a score) is a new slice there too, and needs no remotes or controller: add it to `src/shared/slices.ts` and change it on the server's store. A slice only the client holds, such as a round's time the client counts down, joins the client's store alone:
<!-- end -->
<!-- when: data=none -->
The game starts without a store. Write the first slice with `createProducer`, then a store in `src/client/store.ts`, and add `<ReflexProvider producer={store}>` (`ReflexProvider` from `@rbxts/react-reflex`) to the root's providers, in `src/client/providers.tsx`:
<!-- end -->

```ts
// src/client/round/round-slice.ts
import { createProducer } from "@rbxts/reflex";

export interface RoundState {
	readonly secondsLeft: number | undefined;
}

const initialState: RoundState = { secondsLeft: undefined };

export const roundSlice = createProducer(initialState, {
	setSecondsLeft: (state, secondsLeft: number | undefined): RoundState => ({ ...state, secondsLeft }),
});

export const selectSecondsLeft = (state: { readonly round: RoundState }) => state.round.secondsLeft;
```

<!-- when: data=lapis|profilestore -->
```ts
// src/client/store.ts
import { combineProducers, createBroadcastReceiver } from "@rbxts/reflex";
import { RunService } from "@rbxts/services";
import { roundSlice } from "./round/round-slice";
import { slices } from "../shared/slices";
import { StoreNetwork } from "../shared/store-network";

const events = StoreNetwork.createClient({});

const receiver = createBroadcastReceiver({ start: () => events.start.fire() });

events.dispatch.connect((actions) => receiver.dispatch(actions));

export const store = combineProducers({ ...slices, round: roundSlice });
if (RunService.IsRunning()) store.applyMiddleware(receiver.middleware);
```
<!-- end -->
<!-- when: data=none -->
```ts
// src/client/store.ts
import { combineProducers } from "@rbxts/reflex";
import { roundSlice } from "./round/round-slice";

export const store = combineProducers({ round: roundSlice });
```
<!-- end -->

A controller puts what the server sends into a client slice with its action (`store.setSecondsLeft(seconds)`). A component reads the store with `useSelector(selectSecondsLeft)` from `@rbxts/react-reflex`. A selector returns a value the state holds, not a table it makes, or the component renders again on every action; derive one with `createSelector`. Reflex's API is its README, `node_modules/@rbxts/reflex/README.md`.

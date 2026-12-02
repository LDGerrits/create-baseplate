## State

Client state that several features or screens read lives in one Reflex store, `src/game/store/client/client-store.ts` (in a `client` folder, so it ships only to players), made of a slice per game system: `game/<system>/client/<system>-slice.ts`, a producer holding the system's state and the actions that change it, beside the selectors that read it. The store is always on, so it never imports a feature. Where a value goes:

- A slice, the one of the system that owns the value: what the server sends or the game works out and several features or screens show, such as coins, the inventory or a round's time left. A new concept gets a system of its own in `game/`, with its slice.
- A feature's controller: state only that feature uses.
- A component's `useState`: what only that component shows, such as an open panel, a selected tab or a text box's text. Move it to a slice when another screen needs it.

The store starts with the player's own saved data, the `playerData` slice (`src/game/player-data/client/player-data-slice.ts`): `PlayerDataStoreController` puts each copy the server sends into it, and `selectPlayerData` reads it (undefined until the first copy arrives), or `selectCoins` one field of it; components read it through `usePlayerData()` (the Player data section), which uses that selector. The UI root sits inside a `ReflexProvider` with the store (`src/app/client/ui-controller.tsx`). A new system's slice is written the same way and added to the store: <!-- when: data=lapis|profilestore -->
The game starts without the store. Write the first slice with `createProducer`, then the store, and wrap the UI root in `src/app/client/ui-controller.tsx` in `<ReflexProvider producer={store}>` (`ReflexProvider` from `@rbxts/react-reflex`): <!-- when: data=none -->

```ts
// src/game/round/client/round-slice.ts
import { createProducer } from "@rbxts/reflex";

export interface RoundState {
	/** Seconds until the round ends, as the server last said; undefined between rounds. */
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
// src/game/store/client/client-store.ts
import { combineProducers, type InferState } from "@rbxts/reflex";
import { playerDataSlice } from "../../player-data/client/player-data-slice";
import { roundSlice } from "../../round/client/round-slice";

export const store = combineProducers({ playerData: playerDataSlice, round: roundSlice });
export type RootState = InferState<typeof store>;
```
<!-- end -->
<!-- when: data=none -->
```ts
// src/game/store/client/client-store.ts
import { combineProducers, type InferState } from "@rbxts/reflex";
import { roundSlice } from "../../round/client/round-slice";

export const store = combineProducers({ round: roundSlice });
export type RootState = InferState<typeof store>;
```
<!-- end -->

A controller puts what the server sends into the store with a slice's action, which the store has too (`store.setSecondsLeft(seconds)`), and sends the player's requests to the server. A component reads the store with `useSelector(selectSecondsLeft)` from `@rbxts/react-reflex`, and changes client-only state, such as which menu is open, with the actions of `useProducer<typeof store>()`. A selector returns a value the state holds, not a table it makes, or the component renders again on every action; derive one with `createSelector`. Give each slice a spec and add it to `combineProducers`. Reflex's API is its README, `node_modules/@rbxts/reflex/README.md`.

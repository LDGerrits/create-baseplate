## State

Client state that several features or screens read lives in one Reflex store, `src/game/store/client/client-store.ts` (in a `client` folder, so it ships only to players), made of a slice per game system: `game/<system>/client/<system>-slice.ts`, a producer holding the system's state and the actions that change it, beside the selectors that read it. The store is always on, so it never imports a feature. Where a value goes:

- A slice, the one of the system that owns the value: what the server sends or the game works out and several features or screens show, such as coins, the inventory or a round's time left. A new concept gets a system of its own in `game/`, with its slice.
- A feature's controller: state only that feature uses.
- A component's `useState`: what only that component shows, such as an open panel, a selected tab or a text box's text. Move it to a slice when another screen needs it.

The game starts without the store. Write the first slice with `createProducer`, then the store:

```ts
// src/game/currency/client/currency-slice.ts
import { createProducer } from "@rbxts/reflex";

export interface CurrencyState {
	readonly coins: number | undefined;
}

const initialState: CurrencyState = { coins: undefined };

export const currencySlice = createProducer(initialState, {
	setCoins: (state, coins: number): CurrencyState => ({ ...state, coins }),
});

export const selectCoins = (state: { readonly currency: CurrencyState }) => state.currency.coins;
```

```ts
// src/game/store/client/client-store.ts
import { combineProducers, type InferState } from "@rbxts/reflex";
import { currencySlice } from "../../currency/client/currency-slice";

export const store = combineProducers({ currency: currencySlice });
export type RootState = InferState<typeof store>;
```

A controller puts what the server sends into the store with a slice's action, which the store has too (`store.setCoins(coins)`), and sends the player's requests to the server. A component reads the store with `useSelector(selectCoins)` from `@rbxts/react-reflex`, inside a `ReflexProvider` around the UI root (the build-ui skill shows both), and changes client-only state, such as which menu is open, with the actions of `useProducer<typeof store>()`. A selector returns a value the state holds, not a table it makes, or the component renders again on every action; derive one with `createSelector`. Give each slice a spec and add it to `combineProducers`. Reflex's API is its README, `node_modules/@rbxts/reflex/README.md`.

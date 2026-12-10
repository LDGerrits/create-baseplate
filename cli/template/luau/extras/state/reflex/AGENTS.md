## State

State the UI shows lives in Reflex, one slice per game system: a producer holding the system's state and the actions that change it, beside the selectors that read it. Where a value goes:

- A slice of the system that owns it: anything a component shows that comes from outside it, such as coins, a reward's cooldown or a round's time left. Controllers put there what the server sends, and keep no state for the UI themselves.
- A component's `React.useState`: what only that component shows, such as an open panel. Move it to a slice when another component needs it.

The server and every client hold the same slices, listed in `src/app/shared/Slices.luau`. The server's store (`src/app/server/Store.luau`) is the one to change: its broadcaster sends each action to the clients (of `playerData`, only their own player's), whose stores (`src/app/client/Store.luau`) receive them; `Ui.client.luau` wraps the UI in a `ReflexProvider` with the client's. Reflex types a combined store's actions only as strings, so each store names its type from the slices' `Actions`, and a new slice adds its own there. <!-- when: data=lapis|profilestore -->
The game starts without a store. Write the first slice with `Reflex.createProducer`, then the store: <!-- when: data=none -->

<!-- when: data=none -->
```luau
-- src/currency/client/CurrencySlice.luau
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Reflex = require(ReplicatedStorage.Packages.Reflex)

export type CurrencyState = { coins: number? }

local CurrencySlice = {}

CurrencySlice.producer = Reflex.createProducer({ coins = nil } :: CurrencyState, {
	setCoins = function(state: CurrencyState, coins: number): CurrencyState
		local changed = table.clone(state)
		changed.coins = coins
		return changed
	end,
})

function CurrencySlice.selectCoins(state: { currency: CurrencyState }): number?
	return state.currency.coins
end

return CurrencySlice
```

```luau
-- src/app/client/ClientStore.luau
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Reflex = require(ReplicatedStorage.Packages.Reflex)
local CurrencySlice = require(script.Parent.Parent.currency.CurrencySlice)

local ClientStore = {}

ClientStore.store = Reflex.combineProducers({ currency = CurrencySlice.producer })
export type RootState = typeof(ClientStore.store:getState())

return ClientStore
```
<!-- end -->

A controller puts what the server sends into a client slice with its action, which the store has too (`ClientStore.store.setCoins(coins)`). A component reads the store with `ReactReflex.useSelector(CurrencySlice.selectCoins)` from `ReplicatedStorage.Packages.ReactReflex`, inside a `ReflexProvider` around the UI root (the build-ui skill shows both), and changes client-only state, such as which menu is open, with the actions of `ReactReflex.useProducer()`. A selector returns a value the state holds, not a table it makes, or the component renders again on every action; derive one with `Reflex.createSelector`. Reflex's API is in `Packages/_Index/littensy_reflex@*/reflex/src/types.lua`, and its README beside `src/`.

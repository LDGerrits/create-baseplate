## State

Client state that several features or screens read lives in one Reflex store, `src/game/store/client/ClientStore.luau` (in a `client` folder, so it ships only to players), made of a slice per game system: `game/<system>/client/<System>Slice.luau`, a producer holding the system's state and the actions that change it, beside the selectors that read it. The store is always on, so it never requires a feature. Where a value goes:

- A slice, the one of the system that owns the value: what the server sends or the game works out and several features or screens show, such as coins, the inventory or a round's time left. A new concept gets a system of its own in `game/`, with its slice.
- A feature's controller: state only that feature uses.
- A component's `React.useState`: what only that component shows, such as an open panel, a selected tab or a text box's text. Move it to a slice when another screen needs it.

The game starts without the store. Write the first slice with `Reflex.createProducer`, then the store:

```luau
-- src/game/currency/client/CurrencySlice.luau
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
-- src/game/store/client/ClientStore.luau
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Reflex = require(ReplicatedStorage.Packages.Reflex)
local CurrencySlice = require(script.Parent.Parent.currency.CurrencySlice)

local ClientStore = {}

ClientStore.store = Reflex.combineProducers({ currency = CurrencySlice.producer })
export type RootState = typeof(ClientStore.store:getState())

return ClientStore
```

A controller puts what the server sends into the store with a slice's action, which the store has too (`ClientStore.store.setCoins(coins)`), and sends the player's requests to the server. A component reads the store with `ReactReflex.useSelector(CurrencySlice.selectCoins)` from `ReplicatedStorage.Packages.ReactReflex`, inside a `ReflexProvider` around the UI root (the build-ui skill shows both), and changes client-only state, such as which menu is open, with the actions of `ReactReflex.useProducer()`. A selector returns a value the state holds, not a table it makes, or the component renders again on every action; derive one with `Reflex.createSelector`. Give each slice a spec and add it to `combineProducers`. Reflex's API is in `Packages/_Index/littensy_reflex@*/reflex/src/types.lua`, and its README beside `src/`.

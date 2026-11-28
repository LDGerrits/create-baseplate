## State

Client state lives in one Reflex store, `src/game/store/client/ClientStore.luau` (in a `client` folder, so it ships only to players), made of a slice per game system (`game/<system>/client/<System>Slice.luau`: the store is always on, so it never requires a feature, and state only one feature uses stays in that feature's controller). The game starts without it: write the first slice with `Reflex.createProducer`, then create the store:

```luau
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Reflex = require(ReplicatedStorage.Packages.Reflex)
local CartSlice = require(script.Parent.Parent.cart.CartSlice)

local ClientStore = {}

ClientStore.store = Reflex.combineProducers({ cart = CartSlice.producer })
export type RootState = typeof(ClientStore.store:getState())

return ClientStore
```

Controllers change the store through its actions; UI reads it with `useSelector` from `ReplicatedStorage.Packages.ReactReflex`, inside a `ReflexProvider` (`React.createElement(ReactReflex.ReflexProvider, { producer = store }, ...)`) around the root component. Give each new slice a spec and add it to `combineProducers`. Reflex's API is in `Packages/_Index/littensy_reflex@*/reflex/src/types.lua`.

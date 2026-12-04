local ReplicatedStorage = game:GetService("ReplicatedStorage")

local PlayerDataSlice = require(ReplicatedStorage.Shared.game.playerdata.PlayerDataSlice)
local Reflex = require(ReplicatedStorage.Packages.Reflex)
local Slices = require(ReplicatedStorage.Shared.game.store.Slices)
local StoreRemotes = require(ReplicatedStorage.Shared.game.store.StoreRemotes)

local receiver = Reflex.createBroadcastReceiver({
	start = function()
		return StoreRemotes.start:fire()
	end,
})

StoreRemotes.dispatch:connect(function(actions)
	receiver:dispatch(actions)
end)

export type Store = Reflex.Producer<{ playerData: PlayerDataSlice.State }, PlayerDataSlice.Actions>

local store: Store = Reflex.combineProducers(Slices) :: any -- Reflex types a combined store's actions only as strings
store:applyMiddleware(receiver.middleware)

return store

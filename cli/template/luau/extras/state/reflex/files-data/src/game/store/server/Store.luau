local ReplicatedStorage = game:GetService("ReplicatedStorage")

local PlayerDataSlice = require(ReplicatedStorage.Shared.game.playerdata.PlayerDataSlice)
local Reflex = require(ReplicatedStorage.Packages.Reflex)
local Slices = require(ReplicatedStorage.Shared.game.store.Slices)
local StoreRemotes = require(ReplicatedStorage.Shared.game.store.StoreRemotes)

local broadcaster = Reflex.createBroadcaster({
	producers = Slices,
	dispatch = function(player, actions)
		StoreRemotes.dispatch:fire(player, actions)
	end,
})

StoreRemotes.start:connect(function(player)
	broadcaster:start(player)
end)

export type Store = Reflex.Producer<{ playerData: PlayerDataSlice.State }, PlayerDataSlice.Actions>

local store: Store = Reflex.combineProducers(Slices) :: any -- Reflex types a combined store's actions only as strings
store:applyMiddleware(broadcaster.middleware)

return store

local ReplicatedStorage = game:GetService("ReplicatedStorage")

local PlayerDataSlice = require(ReplicatedStorage.Shared.playerdata.PlayerDataSlice)
local Reflex = require(ReplicatedStorage.Packages.Reflex)
local Slices = require(ReplicatedStorage.Shared.Slices)
local StoreNetwork = require(ReplicatedStorage.Shared.StoreNetwork)

local broadcaster = Reflex.createBroadcaster({
	producers = Slices,
	dispatch = function(player, actions)
		StoreNetwork.dispatch:fire(player, actions)
	end,
	beforeDispatch = function(player, action)
		return PlayerDataSlice.ownPlayerDataAction(player.Name, action)
	end,
	beforeHydrate = function(player, state)
		local own = table.clone(state)
		own.playerData = PlayerDataSlice.ownPlayerData(player.Name, state.playerData)

		return own
	end,
})

StoreNetwork.start:connect(function(player)
	broadcaster:start(player)
end)

export type Store = Reflex.Producer<{ playerData: PlayerDataSlice.State }, PlayerDataSlice.Actions>

local store: Store = Reflex.combineProducers(Slices) :: any -- Reflex types a combined store's actions only as strings
store:applyMiddleware(broadcaster.middleware)

return store

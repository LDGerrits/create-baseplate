local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local CharmSync = require(ReplicatedStorage.Packages.CharmSync)
local PlayerData = require(ReplicatedStorage.Shared.playerdata.PlayerData)
local PlayerDataNetwork = require(ReplicatedStorage.Shared.playerdata.PlayerDataNetwork)
local PlayerDataState = require(script.Parent.PlayerDataState)

local PlayerDataController = {}

function PlayerDataController.start()
	CharmSync.client.addSignals({ [PlayerData.syncKey(Players.LocalPlayer)] = PlayerDataState.set })
	PlayerDataNetwork.sync:connect(CharmSync.client.patch)
end

return PlayerDataController

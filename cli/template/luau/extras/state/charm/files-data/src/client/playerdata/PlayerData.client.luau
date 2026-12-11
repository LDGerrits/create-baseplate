local ReplicatedStorage = game:GetService("ReplicatedStorage")

local CharmSync = require(ReplicatedStorage.Packages.CharmSync)
local PlayerDataNetwork = require(ReplicatedStorage.Shared.playerdata.PlayerDataNetwork)
local PlayerDataState = require(script.Parent.PlayerDataState)

CharmSync.client.addSignals({ playerData = PlayerDataState.set })
PlayerDataNetwork.sync:connect(CharmSync.client.patch)

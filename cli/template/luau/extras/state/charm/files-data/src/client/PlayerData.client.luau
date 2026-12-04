local ReplicatedStorage = game:GetService("ReplicatedStorage")

local CharmSync = require(ReplicatedStorage.Packages.CharmSync)
local PlayerDataRemotes = require(ReplicatedStorage.Shared.PlayerDataRemotes)
local PlayerDataState = require(script.Parent.PlayerDataState)

CharmSync.client.addSignals({ playerData = PlayerDataState.set })
PlayerDataRemotes.sync:connect(CharmSync.client.patch)

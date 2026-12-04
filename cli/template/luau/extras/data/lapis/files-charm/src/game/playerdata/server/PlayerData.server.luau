local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local ServerScriptService = game:GetService("ServerScriptService")

local Charm = require(ReplicatedStorage.Packages.Charm)
local CharmSync = require(ReplicatedStorage.Packages.CharmSync)
local DataStoreServiceMock = require(ServerScriptService.ServerPackages.DataStoreServiceMock)
local Lapis = require(ServerScriptService.ServerPackages.Lapis)
local PlayerData = require(ReplicatedStorage.Shared.game.playerdata.PlayerData)
local PlayerDataRemotes = require(ReplicatedStorage.Shared.game.playerdata.PlayerDataRemotes)
local PlayerDataState = require(script.Parent.PlayerDataState)
local t = require(ReplicatedStorage.Packages.t)

if RunService:IsStudio() then
	Lapis.setConfig({
		dataStoreService = DataStoreServiceMock.new() :: any, -- the mock isn't typed as a DataStoreService
	})
end

local collection = Lapis.createCollection("PlayerData", {
	defaultData = PlayerData.DEFAULT,
	validate = t.strictInterface({ coins = t.number }),
})

local documents = {}

local function load(player: Player)
	local loaded, document = collection:load(`Player_{player.UserId}`, { player.UserId }):await()
	if not loaded then
		player:Kick("Your data didn't load. Please rejoin.")
		return
	end
	if player.Parent ~= Players then
		document:close():catch(warn)
		return
	end
	local data = Charm.computed(function()
		return PlayerDataState.get(player.Name)
	end)
	local unsubscribe = Charm.subscribe(data, function(value)
		if value then
			document:write(value)
		end
	end)
	document:beforeClose(function()
		unsubscribe()
		CharmSync.server.removeClient(player)
		PlayerDataState.set(player.Name, nil)
		documents[player] = nil
	end)
	documents[player] = document
	PlayerDataState.set(player.Name, document:read())
	CharmSync.server.addSignalsToClient(player, { playerData = data })
end

CharmSync.server.connect(function(player, payloads)
	PlayerDataRemotes.sync:fire(player, payloads)
end)

Players.PlayerAdded:Connect(load)
Players.PlayerRemoving:Connect(function(player)
	local document = documents[player]
	if document then
		document:close():catch(warn)
	end
end)
for _, player in Players:GetPlayers() do
	task.spawn(load, player)
end

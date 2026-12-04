local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local ServerScriptService = game:GetService("ServerScriptService")

local DataStoreServiceMock = require(ServerScriptService.ServerPackages.DataStoreServiceMock)
local Lapis = require(ServerScriptService.ServerPackages.Lapis)
local PlayerData = require(ReplicatedStorage.Shared.game.playerdata.PlayerData)
local PlayerDataSlice = require(ReplicatedStorage.Shared.game.playerdata.PlayerDataSlice)
local t = require(ReplicatedStorage.Packages.t)
local Store = require(script.Parent.Parent.store.Store)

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
	local unsubscribe = Store:subscribe(PlayerDataSlice.selectPlayerData(player.Name), function(value)
		if value then
			document:write(value)
		end
	end)
	document:beforeClose(function()
		unsubscribe()
		Store.closePlayerData(player.Name)
		documents[player] = nil
	end)
	documents[player] = document
	Store.loadPlayerData(player.Name, document:read())
end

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

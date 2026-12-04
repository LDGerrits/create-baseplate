local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local ServerScriptService = game:GetService("ServerScriptService")

local DataStoreServiceMock = require(ServerScriptService.ServerPackages.DataStoreServiceMock)
local Lapis = require(ServerScriptService.ServerPackages.Lapis)
local PlayerData = require(ReplicatedStorage.Shared.game.playerdata.PlayerData)
local t = require(ReplicatedStorage.Packages.t)

type PlayerData = PlayerData.PlayerData

if RunService:IsStudio() then
	Lapis.setConfig({
		dataStoreService = DataStoreServiceMock.new() :: any, -- the mock isn't typed as a DataStoreService
	})
end

local collection = Lapis.createCollection("PlayerData", {
	defaultData = PlayerData.DEFAULT,
	validate = t.strictInterface({ coins = t.number }),
})

local sessions = {}

local function leaderstat(player: Player, coins: number): IntValue
	local leaderstats = Instance.new("Folder")
	leaderstats.Name = "leaderstats"
	local value = Instance.new("IntValue")
	value.Name = "Coins"
	value.Value = coins
	value.Parent = leaderstats
	leaderstats.Parent = player
	return value
end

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
	document:beforeClose(function()
		sessions[player] = nil
	end)
	sessions[player] = { document = document, coins = leaderstat(player, document:read().coins) }
end

local function unload(player: Player)
	local session = sessions[player]
	if session then
		session.document:close():catch(warn)
	end
end

local function update(player: Player, change: (PlayerData) -> PlayerData)
	local session = sessions[player]
	if session then
		local data = change(session.document:read())
		session.document:write(data)
		session.coins.Value = data.coins
	end
end

return {
	load = load,
	unload = unload,
	update = update,
}

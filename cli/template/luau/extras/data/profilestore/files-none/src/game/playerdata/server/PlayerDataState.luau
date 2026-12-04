local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local ServerScriptService = game:GetService("ServerScriptService")

local PlayerData = require(ReplicatedStorage.Shared.game.playerdata.PlayerData)
local ProfileStore = require(ServerScriptService.ServerPackages.ProfileStore)

type PlayerData = PlayerData.PlayerData

-- ProfileStore types its data as `T & JSONAcceptable`, which the type solver doesn't see a table of named fields is.
local STORE = ProfileStore.New("PlayerData", PlayerData.DEFAULT :: PlayerData & ProfileStore.JSONAcceptable)
local store: typeof(STORE.Mock) = if RunService:IsStudio() then STORE.Mock else STORE

type Session = {
	profile: typeof(assert(STORE:StartSessionAsync("", {}))),
	coins: IntValue,
}

local sessions: { [Player]: Session } = {}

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
	local profile = store:StartSessionAsync(`Player_{player.UserId}`, {
		Cancel = function()
			return player.Parent ~= Players
		end,
	})
	if not profile then
		player:Kick("Your data didn't load. Please rejoin.")
		return
	end
	profile:AddUserId(player.UserId)
	profile:Reconcile()
	profile.OnSessionEnd:Connect(function()
		sessions[player] = nil
		player:Kick("Your data was opened in another server. Please rejoin.")
	end)
	if player.Parent ~= Players then
		profile:EndSession()
		return
	end
	sessions[player] = { profile = profile, coins = leaderstat(player, profile.Data.coins) }
end

local function unload(player: Player)
	local session = sessions[player]
	if session then
		session.profile:EndSession()
	end
end

local function update(player: Player, change: (PlayerData) -> PlayerData)
	local session = sessions[player]
	if session then
		session.profile.Data = change(session.profile.Data)
		session.coins.Value = session.profile.Data.coins
	end
end

return {
	load = load,
	unload = unload,
	update = update,
}

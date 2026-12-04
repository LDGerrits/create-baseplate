local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local ServerScriptService = game:GetService("ServerScriptService")

local PlayerData = require(ReplicatedStorage.Shared.game.playerdata.PlayerData)
local PlayerDataSlice = require(ReplicatedStorage.Shared.game.playerdata.PlayerDataSlice)
local ProfileStore = require(ServerScriptService.ServerPackages.ProfileStore)
local Store = require(script.Parent.Parent.store.Store)

type PlayerData = PlayerData.PlayerData

-- ProfileStore types its data as `T & JSONAcceptable`, which the type solver doesn't see a table of named fields is.
local STORE = ProfileStore.New("PlayerData", PlayerData.DEFAULT :: PlayerData & ProfileStore.JSONAcceptable)
local store: typeof(STORE.Mock) = if RunService:IsStudio() then STORE.Mock else STORE

local sessions: { [Player]: typeof(assert(STORE:StartSessionAsync("", {}))) } = {}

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
	local unsubscribe = Store:subscribe(PlayerDataSlice.selectPlayerData(player.Name), function(value: PlayerData?)
		if value then
			profile.Data = value :: PlayerData & ProfileStore.JSONAcceptable
		end
	end)
	profile.OnSessionEnd:Connect(function()
		unsubscribe()
		Store.closePlayerData(player.Name)
		sessions[player] = nil
		player:Kick("Your data was opened in another server. Please rejoin.")
	end)
	if player.Parent ~= Players then
		profile:EndSession()
		return
	end
	sessions[player] = profile
	Store.loadPlayerData(player.Name, profile.Data)
end

Players.PlayerAdded:Connect(load)
Players.PlayerRemoving:Connect(function(player)
	local profile = sessions[player]
	if profile then
		profile:EndSession()
	end
end)
for _, player in Players:GetPlayers() do
	task.spawn(load, player)
end

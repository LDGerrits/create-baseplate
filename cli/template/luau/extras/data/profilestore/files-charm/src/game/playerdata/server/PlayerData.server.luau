local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local ServerScriptService = game:GetService("ServerScriptService")

local Charm = require(ReplicatedStorage.Packages.Charm)
local CharmSync = require(ReplicatedStorage.Packages.CharmSync)
local PlayerData = require(ReplicatedStorage.Shared.game.playerdata.PlayerData)
local PlayerDataRemotes = require(ReplicatedStorage.Shared.game.playerdata.PlayerDataRemotes)
local PlayerDataState = require(script.Parent.PlayerDataState)
local ProfileStore = require(ServerScriptService.ServerPackages.ProfileStore)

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
	local data = Charm.computed(function()
		return PlayerDataState.get(player.Name)
	end)
	local unsubscribe = Charm.subscribe(data, function(value: PlayerData?)
		if value then
			profile.Data = value :: PlayerData & ProfileStore.JSONAcceptable
		end
	end)
	profile.OnSessionEnd:Connect(function()
		unsubscribe()
		CharmSync.server.removeClient(player)
		PlayerDataState.set(player.Name, nil)
		sessions[player] = nil
		player:Kick("Your data was opened in another server. Please rejoin.")
	end)
	if player.Parent ~= Players then
		profile:EndSession()
		return
	end
	sessions[player] = profile
	PlayerDataState.set(player.Name, profile.Data)
	CharmSync.server.addSignalsToClient(player, { playerData = data })
end

CharmSync.server.connect(function(player, payloads)
	PlayerDataRemotes.sync:fire(player, payloads)
end)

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

local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")

local PlayerData = require(script.Parent.PlayerData)
local ProfileStore = require(ServerScriptService.ServerPackages.ProfileStore)
local Signal = require(ReplicatedStorage.Packages.Signal)

type PlayerData = PlayerData.PlayerData

-- ProfileStore types its data as `T & JSONAcceptable`; the new type solver doesn't see that a table
-- of named fields is one, so the data says so where it goes in.
local STORE = ProfileStore.New("PlayerData", PlayerData.DEFAULT :: PlayerData & ProfileStore.JSONAcceptable)
-- The types of this store and the profiles it returns. Written as `ProfileStore.Profile<PlayerData>`,
-- the type checker can't match it to them, so it's read off the store; `typeof` runs nothing.
type Store = typeof(STORE.Mock)
type Profile = typeof(assert(STORE:StartSessionAsync("", {})))

local PlayerDataService = {}

-- Fires with a player and their data once it has loaded.
PlayerDataService.loaded = Signal.new() :: Signal.Signal<Player, PlayerData>

local store: Store = if RunService:IsStudio() then STORE.Mock else STORE
local profiles: { [number]: Profile } = {}
local waiting: { [number]: { (player: Player, data: PlayerData) -> () } } = {}

-- Announces a player whose data has loaded, to `loaded` and to whoever waits in `whenLoaded`.
local function announce(player: Player, data: PlayerData)
	local callbacks = waiting[player.UserId]
	waiting[player.UserId] = nil
	PlayerDataService.loaded:Fire(player, data)
	if callbacks then
		for _, callback in callbacks do
			task.spawn(callback, player, data)
		end
	end
end

function PlayerDataService.useMockStore()
	store = STORE.Mock
end

-- For specs: saves `saved` for the player in the mock store, as an earlier version of the game would
-- have left it, so a spec can load it and read what `Reconcile` made of it. Call it after `useMockStore`.
function PlayerDataService.seed(userId: number, saved: { [string]: any })
	local profile = assert(store:StartSessionAsync(`Player_{userId}`, {}), "the mock store started no session")
	profile.Data = saved :: any -- an earlier save lacks the fields added since
	profile:EndSession()
end

function PlayerDataService.load(userId: number, cancel: (() -> boolean)?): boolean
	local profile = store:StartSessionAsync(`Player_{userId}`, { Cancel = cancel })
	if profile == nil then
		return false
	end
	profile:AddUserId(userId)
	profile:Reconcile()
	profile.OnSessionEnd:Connect(function()
		local releasedHere = profiles[userId] ~= profile
		if releasedHere then
			return
		end
		-- The session ended without a release, as when another server took it: the player's changes
		-- would no longer save, so they rejoin with the latest data.
		profiles[userId] = nil
		local player = Players:GetPlayerByUserId(userId)
		if player then
			player:Kick("Your data was loaded on another server. Please rejoin.")
		end
	end)
	profiles[userId] = profile
	return true
end

function PlayerDataService.get(userId: number): PlayerData?
	local profile = profiles[userId]
	return if profile then profile.Data else nil
end

-- Calls `callback` with the player and their data: now when it has loaded, else once it does. It
-- doesn't run if the player leaves first.
function PlayerDataService.whenLoaded(player: Player, callback: (player: Player, data: PlayerData) -> ())
	local data = PlayerDataService.get(player.UserId)
	if data then
		callback(player, data)
		return
	end
	local callbacks = waiting[player.UserId] or {}
	waiting[player.UserId] = callbacks
	table.insert(callbacks, callback)
end

function PlayerDataService.update(userId: number, change: (data: PlayerData) -> PlayerData): boolean
	local profile = profiles[userId]
	if profile == nil then
		return false
	end
	profile.Data = change(profile.Data) :: PlayerData & ProfileStore.JSONAcceptable
	return true
end

function PlayerDataService.release(userId: number)
	waiting[userId] = nil
	local profile = profiles[userId]
	if profile == nil then
		return
	end
	profiles[userId] = nil
	profile:EndSession()
end

-- Loads a joining player's data, and announces it once it has. Kicks the player when it can't load.
function PlayerDataService.join(player: Player)
	local function hasLeft()
		return player.Parent == nil
	end
	local loaded = PlayerDataService.load(player.UserId, hasLeft)
	if hasLeft() then
		PlayerDataService.release(player.UserId)
	elseif not loaded then
		player:Kick("Your data couldn't load. Please rejoin.")
	else
		announce(player, PlayerDataService.get(player.UserId) :: PlayerData)
	end
end

function PlayerDataService.start()
	-- Players can join before this service starts, as in a Studio playtest.
	for _, player in Players:GetPlayers() do
		task.spawn(PlayerDataService.join, player)
	end
	Players.PlayerAdded:Connect(PlayerDataService.join)
	Players.PlayerRemoving:Connect(function(player)
		PlayerDataService.release(player.UserId)
	end)
end

return PlayerDataService

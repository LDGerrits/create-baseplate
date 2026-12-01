local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")

local PlayerData = require(ReplicatedStorage.Shared.game.playerdata.PlayerData)
local PlayerDataNetwork = require(ReplicatedStorage.Shared.game.playerdata.PlayerDataNetwork)
local ProfileStore = require(ServerScriptService.ServerPackages.ProfileStore)
local Signal = require(ReplicatedStorage.Packages.Signal)

type PlayerData = PlayerData.PlayerData

-- ProfileStore types its data as `T & JSONAcceptable`; the new type solver doesn't see that a table
-- of named fields is one, so the data says so where it goes in.
local STORE_NAME = "PlayerData"
local STORE = ProfileStore.New(STORE_NAME, PlayerData.DEFAULT :: PlayerData & ProfileStore.JSONAcceptable)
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
-- The players who joined and loaded, to send their data to, and those whose data changed since it was last sent.
local players: { [number]: Player } = {}
local unsent: { [number]: true } = {}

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

-- Replaces the player's data with what `change` returns, a changed copy, and sends it to the player.
-- Returns false when it isn't loaded. When `change` errors, the data stays as it was.
function PlayerDataService.update(userId: number, change: (data: PlayerData) -> PlayerData): boolean
	local profile = profiles[userId]
	if profile == nil then
		return false
	end
	local changed = change(profile.Data)
	if changed ~= profile.Data then
		profile.Data = changed :: PlayerData & ProfileStore.JSONAcceptable
		unsent[userId] = true
	end
	return true
end

-- Saves the player's data now and waits for a save to finish. Returns the data that save wrote, which
-- can be an earlier save's that was under way, so check that it holds your change and call again when
-- not. Returns nil when the player isn't loaded, the save fails or their session ends first.
function PlayerDataService.saveAsync(userId: number): PlayerData?
	local profile = profiles[userId]
	if profile == nil or not profile:IsActive() then
		return nil
	end
	local thread = coroutine.running()
	local finished, yielded = false, false
	local saved: PlayerData? = nil
	local connections: { { Disconnect: (any) -> () } } = {}
	local function finish(data: PlayerData?)
		if finished then
			return
		end
		finished, saved = true, data
		for _, connection in connections do
			connection:Disconnect()
		end
		if yielded then
			task.spawn(thread)
		end
	end
	table.insert(connections, profile.OnAfterSave:Connect(finish))
	table.insert(
		connections,
		profile.OnSessionEnd:Connect(function()
			finish(nil)
		end)
	)
	table.insert(
		connections,
		ProfileStore.OnError:Connect(function(_, storeName, key)
			if storeName == STORE_NAME and key == profile.Key then
				finish(nil)
			end
		end)
	)
	profile:Save()
	if not finished then
		yielded = true
		coroutine.yield()
	end
	return saved
end

local function sendToClient(player: Player, data: PlayerData)
	PlayerDataNetwork.changed:fire(player, data)
end

-- Sends each player whose data changed since the last call their latest copy, one per player however
-- many updates there were. Runs every frame; a spec passes its own `send`.
function PlayerDataService.flush(send: ((player: Player, data: PlayerData) -> ())?)
	local deliver: (player: Player, data: PlayerData) -> () = send or sendToClient
	local userIds = unsent
	unsent = {}
	for userId in userIds do
		local player, data = players[userId], PlayerDataService.get(userId)
		if player and data then
			deliver(player, data)
		end
	end
end

function PlayerDataService.release(userId: number)
	waiting[userId] = nil
	players[userId] = nil
	unsent[userId] = nil
	local profile = profiles[userId]
	if profile == nil then
		return
	end
	profiles[userId] = nil
	profile:EndSession()
end

-- Loads a joining player's data, announces it and sends it to them once it has. Kicks the player when
-- it can't load.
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
		players[player.UserId] = player
		unsent[player.UserId] = true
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
	RunService.Heartbeat:Connect(function()
		PlayerDataService.flush()
	end)
end

return PlayerDataService

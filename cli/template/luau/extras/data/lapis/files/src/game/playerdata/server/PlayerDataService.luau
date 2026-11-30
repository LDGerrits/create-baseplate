local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local ServerScriptService = game:GetService("ServerScriptService")

local DataStoreServiceMock = require(ServerScriptService.ServerPackages.DataStoreServiceMock)
local Lapis = require(ServerScriptService.ServerPackages.Lapis)
local PlayerData = require(script.Parent.PlayerData)
local Signal = require(ReplicatedStorage.Packages.Signal)
local t = require(ReplicatedStorage.Packages.t)

type PlayerData = PlayerData.PlayerData
type Collection = Lapis.Collection<PlayerData>
type Document = Lapis.Document<PlayerData>

local mockStore: any = nil -- the mock isn't typed as DataStoreService
local mockName = ""

local function useMockDataStore()
	mockStore = DataStoreServiceMock.new()
	Lapis.setConfig({ dataStoreService = mockStore })
end

if RunService:IsStudio() then
	useMockDataStore()
end

-- Lapis refuses to load data this rejects, and the player can't join: give each new field a
-- migration below that adds it to data saved before.
local validate = t.strictInterface({ coins = t.number })

local function newCollection(name: string): Collection
	return Lapis.createCollection(name, {
		defaultData = PlayerData.DEFAULT,
		validate = validate,
		migrations = {},
	})
end

local PlayerDataService = {}

-- Fires with a player and their data once it has loaded.
PlayerDataService.loaded = Signal.new() :: Signal.Signal<Player, PlayerData>

-- The game's collection is made on the first load, not when this module loads: Lapis allows one
-- collection per name, and a spec switches to its own before any load.
local collection: Collection? = nil
local documents: { [number]: Document } = {}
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

function PlayerDataService.useMockCollection(name: string)
	useMockDataStore()
	mockName = name
	collection = newCollection(name)
end

-- For specs: saves `saved` for the player in the mock collection, as an earlier version of the game
-- would have left it, so a spec can load it and read what the migrations made of it. Lapis stores a
-- document with the number of migrations it had run (`migrationVersion`: 0 before any existed). Call
-- it after `useMockCollection`, and only while physics runs, as for `load`.
function PlayerDataService.seed(userId: number, saved: { [string]: any }, migrationVersion: number?)
	local version = migrationVersion or 0
	mockStore:GetDataStore(mockName):UpdateAsync(`Player_{userId}`, function()
		return { data = saved, migrationVersion = version, lastCompatibleVersion = version }
	end)
end

function PlayerDataService.load(userId: number): boolean
	local current = collection or newCollection("PlayerData")
	collection = current
	local ok, result = current:load(`Player_{userId}`, { userId }):await()
	if not ok then
		warn(`Player {userId}'s data didn't load: {result}`)
		return false
	end
	documents[userId] = result
	return true
end

-- The player's data, or nil when it isn't loaded. Lapis freezes it: change it through `update`.
function PlayerDataService.get(userId: number): PlayerData?
	local document = documents[userId]
	return if document then document:read() else nil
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

-- Replaces the player's data with what `change` returns, a changed copy: `table.clone(data)`, and a clone of each nested table it changes.
-- Returns false when it isn't loaded.
function PlayerDataService.update(userId: number, change: (data: PlayerData) -> PlayerData): boolean
	local document = documents[userId]
	if document == nil then
		return false
	end
	document:write(change(document:read()))
	return true
end

function PlayerDataService.release(userId: number)
	waiting[userId] = nil
	local document = documents[userId]
	if document == nil then
		return
	end
	documents[userId] = nil
	document:close():catch(warn)
end

-- Loads a joining player's data, and announces it once it has. Kicks the player when it can't load.
function PlayerDataService.join(player: Player)
	local loaded = PlayerDataService.load(player.UserId)
	local hasLeft = player.Parent == nil
	if hasLeft then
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

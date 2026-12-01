local ReplicatedStorage = game:GetService("ReplicatedStorage")

local PlayerData = require(ReplicatedStorage.Shared.game.playerdata.PlayerData)
local PlayerDataNetwork = require(ReplicatedStorage.Shared.game.playerdata.PlayerDataNetwork)
local Signal = require(ReplicatedStorage.Packages.Signal)

type PlayerData = PlayerData.PlayerData

-- The local player's saved data, as the server last sent it. Read-only here: the server owns it, and
-- a change goes through a request to a service.
local PlayerDataController = {}

-- Fires with each copy the server sends.
PlayerDataController.changed = Signal.new() :: Signal.Signal<PlayerData>

local current: PlayerData? = nil
local waiting: { (data: PlayerData) -> () } = {}

-- The latest copy, or nil before the first arrives.
function PlayerDataController.get(): PlayerData?
	return current
end

-- Calls `callback` with the data: now when a copy has arrived, else once the first does.
function PlayerDataController.whenLoaded(callback: (data: PlayerData) -> ())
	if current then
		callback(current)
		return
	end
	table.insert(waiting, callback)
end

-- Takes a copy the server sent. The network calls it; a spec calls it with its own.
function PlayerDataController.receive(data: PlayerData)
	current = data
	local callbacks = waiting
	waiting = {}
	PlayerDataController.changed:Fire(data)
	for _, callback in callbacks do
		task.spawn(callback, data)
	end
end

function PlayerDataController.start()
	-- Roblox holds what the server sent before this connects, so the first copy isn't missed.
	PlayerDataNetwork.changed:connect(PlayerDataController.receive)
end

return PlayerDataController

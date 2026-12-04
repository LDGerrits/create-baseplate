local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Charm = require(ReplicatedStorage.Packages.Charm)
local PlayerData = require(ReplicatedStorage.Shared.game.playerdata.PlayerData)

type PlayerData = PlayerData.PlayerData

local getAll, setAll = Charm.signal({} :: { [string]: PlayerData? })

local function get(name: string): PlayerData?
	return getAll()[name]
end

local function set(name: string, data: PlayerData?)
	setAll(function(all)
		local copy = table.clone(all)
		copy[name] = data
		return copy
	end)
end

local function update(name: string, change: (PlayerData) -> PlayerData)
	local data = get(name)
	if data then
		set(name, change(data))
	end
end

return {
	get = get,
	set = set,
	update = update,
}

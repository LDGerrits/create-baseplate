local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Charm = require(ReplicatedStorage.Packages.Charm)
local PlayerData = require(ReplicatedStorage.Shared.PlayerData)

local get, set = Charm.signal(nil :: PlayerData.PlayerData?)

return {
	get = get,
	set = set,
}

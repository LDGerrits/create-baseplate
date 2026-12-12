local ReplicatedStorage = game:GetService("ReplicatedStorage")

local PlayerData = require(ReplicatedStorage.Shared.playerdata.PlayerData)

type PlayerData = PlayerData.PlayerData

local function payout(data: PlayerData): PlayerData
	local changed = table.clone(data)
	changed.coins += 1

	return changed
end

return payout

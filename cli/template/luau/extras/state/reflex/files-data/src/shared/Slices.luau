local ReplicatedStorage = game:GetService("ReplicatedStorage")

local PlayerDataSlice = require(ReplicatedStorage.Shared.playerdata.PlayerDataSlice)

return {
	playerData = PlayerDataSlice.slice,
}

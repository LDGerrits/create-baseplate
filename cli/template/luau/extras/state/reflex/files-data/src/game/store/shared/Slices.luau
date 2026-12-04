local ReplicatedStorage = game:GetService("ReplicatedStorage")

local PlayerDataSlice = require(ReplicatedStorage.Shared.game.playerdata.PlayerDataSlice)

return {
	playerData = PlayerDataSlice.slice,
}

local ReplicatedStorage = game:GetService("ReplicatedStorage")

local PlayerDataSlice = require(ReplicatedStorage.Shared.PlayerDataSlice)

return {
	playerData = PlayerDataSlice.slice,
}

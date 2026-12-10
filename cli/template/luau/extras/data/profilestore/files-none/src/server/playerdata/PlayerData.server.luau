local Players = game:GetService("Players")

local PlayerDataState = require(script.Parent.PlayerDataState)

Players.PlayerAdded:Connect(PlayerDataState.load)
Players.PlayerRemoving:Connect(PlayerDataState.unload)

for _, player in Players:GetPlayers() do
	task.spawn(PlayerDataState.load, player)
end

local Players = game:GetService("Players")

local PlayerDataState = require(script.Parent.Parent.playerdata.PlayerDataState)
local payout = require(script.Parent.Payout)

while true do
	task.wait(60)

	for _, player in Players:GetPlayers() do
		PlayerDataState.update(player.Name, payout)
	end
end

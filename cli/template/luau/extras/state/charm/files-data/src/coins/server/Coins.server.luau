local Players = game:GetService("Players")

local PlayerDataState = require(script.Parent.Parent.playerdata.PlayerDataState)

while true do
	task.wait(60)

	for _, player in Players:GetPlayers() do
		PlayerDataState.update(player.Name, function(data)
			local changed = table.clone(data)
			changed.coins += 1

			return changed
		end)
	end
end

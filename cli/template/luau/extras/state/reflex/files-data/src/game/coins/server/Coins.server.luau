local Players = game:GetService("Players")

local Store = require(script.Parent.Parent.store.Store)

while true do
	task.wait(60)
	for _, player in Players:GetPlayers() do
		Store.addCoins(player.Name, 1)
	end
end

-- no-spec: tests/e2e/coins.luau plays the timer
local Players = game:GetService("Players")

local Store = require(script.Parent.Parent.Store)

local INTERVAL = 60

local CoinsService = {}

function CoinsService.start()
	task.spawn(function()
		while true do
			task.wait(INTERVAL)

			for _, player in Players:GetPlayers() do
				Store.addCoins(player.Name, 1)
			end
		end
	end)
end

return CoinsService

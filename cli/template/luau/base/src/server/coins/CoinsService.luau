-- no-spec: Payout is the rule and has the spec; tests/e2e/coins.luau plays the timer
local Players = game:GetService("Players")

local PlayerDataState = require(script.Parent.Parent.playerdata.PlayerDataState)
local payout = require(script.Parent.Payout)

local INTERVAL = 60

local CoinsService = {}

function CoinsService.start()
	task.spawn(function()
		while true do
			task.wait(INTERVAL)

			for _, player in Players:GetPlayers() do
				PlayerDataState.update(player.Name, payout)
			end
		end
	end)
end

return CoinsService

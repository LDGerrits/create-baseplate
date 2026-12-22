local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Vide = require(ReplicatedStorage.Packages.Vide)

local Coins = require(script.Parent.coins.Coins)
local Counter = require(script.Parent.dailyreward.Counter)
local DailyRewardController = require(script.Parent.dailyreward.DailyRewardController)
local PlayerDataState = require(script.Parent.playerdata.PlayerDataState)
local VideCharm = require(ReplicatedStorage.Packages.VideCharm)

local create = Vide.create

local function App()
	local reward = Vide.source(DailyRewardController.getReward())

	Vide.cleanup(DailyRewardController.subscribe(function(value)
		reward(value)
	end))

	local data = VideCharm.useAtom(PlayerDataState.get)

	return create("ScreenGui")({
		Name = "App",
		ResetOnSpawn = false,
		Coins({
			amount = function()
				local loaded = data()
				return if loaded then loaded.coins else 0
			end,
		}),
		Counter({ reward = reward }),
	})
end

return App

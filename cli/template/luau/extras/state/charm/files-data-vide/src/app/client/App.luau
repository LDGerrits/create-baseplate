local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Coins = require(script.Parent.Parent.game.coins.Coins)
local PlayerDataState = require(script.Parent.Parent.game.playerdata.PlayerDataState)
local Vide = require(ReplicatedStorage.Packages.Vide)
local VideCharm = require(ReplicatedStorage.Packages.VideCharm)

local create = Vide.create
local show = Vide.show

local function App()
	local data = VideCharm.useAtom(PlayerDataState.get)
	return create("ScreenGui")({
		Name = "App",
		ResetOnSpawn = false,
		IgnoreGuiInset = true,

		show(function()
			return data() ~= nil
		end, function()
			return Coins({
				amount = function()
					local loaded = data()
					return if loaded then loaded.coins else 0
				end,
			})
		end),
	})
end

return App

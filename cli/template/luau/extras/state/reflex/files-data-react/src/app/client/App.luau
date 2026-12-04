local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Coins = require(script.Parent.Parent.game.coins.Coins)
local PlayerDataSlice = require(ReplicatedStorage.Shared.game.playerdata.PlayerDataSlice)
local React = require(ReplicatedStorage.Packages.React)
local ReactReflex = require(ReplicatedStorage.Packages.ReactReflex)

local selectOwnData = PlayerDataSlice.selectPlayerData(Players.LocalPlayer.Name)

local function App()
	local data = ReactReflex.useSelector(selectOwnData)
	return React.createElement("ScreenGui", { ResetOnSpawn = false, IgnoreGuiInset = true }, {
		Coins = if data then React.createElement(Coins, { amount = data.coins }) else nil,
	})
end

return App

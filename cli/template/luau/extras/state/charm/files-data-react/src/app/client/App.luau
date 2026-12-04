local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Coins = require(script.Parent.Parent.game.coins.Coins)
local PlayerDataState = require(script.Parent.Parent.game.playerdata.PlayerDataState)
local React = require(ReplicatedStorage.Packages.React)
local ReactCharm = require(ReplicatedStorage.Packages.ReactCharm)

local function App()
	local data = ReactCharm.useAtom(PlayerDataState.get)
	return React.createElement("ScreenGui", { ResetOnSpawn = false, IgnoreGuiInset = true }, {
		Coins = if data then React.createElement(Coins, { amount = data.coins }) else nil,
	})
end

return App

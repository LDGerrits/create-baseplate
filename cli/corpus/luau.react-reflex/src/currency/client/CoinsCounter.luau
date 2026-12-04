local ReplicatedStorage = game:GetService("ReplicatedStorage")

local React = require(ReplicatedStorage.Packages.React)
local ReactReflex = require(ReplicatedStorage.Packages.ReactReflex)

local CurrencySlice = require(script.Parent.CurrencySlice)

local function CoinsCounter()
	local coins = ReactReflex.useSelector(CurrencySlice.selectCoins)

	return React.createElement("TextLabel", {
		Text = `Coins: {coins or "..."}`,
		Size = UDim2.fromOffset(120, 30),
	})
end

return CoinsCounter

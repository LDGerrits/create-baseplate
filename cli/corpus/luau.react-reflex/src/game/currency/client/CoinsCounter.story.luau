local ReplicatedStorage = game:GetService("ReplicatedStorage")

local React = require(ReplicatedStorage.Packages.React)
local ReactReflex = require(ReplicatedStorage.Packages.ReactReflex)
local ReactRoblox = require(ReplicatedStorage.Packages.ReactRoblox)
local UILabs = require(ReplicatedStorage.DevPackages.UILabs)

local ClientStore = require(script.Parent.Parent.store.ClientStore)
local CoinsCounter = require(script.Parent.CoinsCounter)

return UILabs.CreateReactStory({
	react = React,
	reactRoblox = ReactRoblox,
}, function()
	return React.createElement(ReactReflex.ReflexProvider, {
		producer = ClientStore.store,
		initialState = { currency = { coins = 120 } },
	}, React.createElement(CoinsCounter))
end)

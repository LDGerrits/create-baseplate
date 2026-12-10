local ReplicatedStorage = game:GetService("ReplicatedStorage")

local React = require(ReplicatedStorage.Packages.React)
local ReactRoblox = require(ReplicatedStorage.Packages.ReactRoblox)
local UILabs = require(ReplicatedStorage.DevPackages.UILabs)

local Coins = require(script.Parent.Coins)

return UILabs.CreateReactStory({
	react = React,
	reactRoblox = ReactRoblox,
	controls = { amount = 120 },
}, function(props)
	return React.createElement(Coins, { amount = props.controls.amount })
end)

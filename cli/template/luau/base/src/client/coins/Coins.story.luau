local ReplicatedStorage = game:GetService("ReplicatedStorage")

local UILabs = require(ReplicatedStorage.DevPackages.UILabs)
local Vide = require(ReplicatedStorage.Packages.Vide)

local Coins = require(script.Parent.Coins)

return UILabs.CreateVideStory({
	vide = Vide,
	controls = { amount = 120 },
}, function(props)
	return Coins({ amount = props.controls.amount })
end)

local ReplicatedStorage = game:GetService("ReplicatedStorage")

local UILabs = require(ReplicatedStorage.DevPackages.UILabs)
local Vide = require(ReplicatedStorage.Packages.Vide)

local Counter = require(script.Parent.Counter)
local Reward = require(script.Parent.Reward)

return UILabs.CreateVideStory({
	vide = Vide,
	controls = { secondsLeft = UILabs.Number(0, 0) },
}, function(props)
	return Counter({
		reward = function()
			return Reward.fromSecondsLeft(props.controls.secondsLeft())
		end,
	})
end)

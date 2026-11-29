local ReplicatedStorage = game:GetService("ReplicatedStorage")

local UILabs = require(ReplicatedStorage.DevPackages.UILabs)
local Vide = require(ReplicatedStorage.Packages.Vide)

local Button = require(script.Parent.Button)

return UILabs.CreateVideStory({
	vide = Vide,
	controls = { text = "Play", enabled = true },
}, function(props)
	return Button({
		text = props.controls.text,
		enabled = props.controls.enabled,
		onClick = function()
			print("clicked")
		end,
	})
end)

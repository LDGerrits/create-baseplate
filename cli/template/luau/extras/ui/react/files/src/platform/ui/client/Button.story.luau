local ReplicatedStorage = game:GetService("ReplicatedStorage")

local React = require(ReplicatedStorage.Packages.React)
local ReactRoblox = require(ReplicatedStorage.Packages.ReactRoblox)
local UILabs = require(ReplicatedStorage.DevPackages.UILabs)

local Button = require(script.Parent.Button)

return UILabs.CreateReactStory({
	react = React,
	reactRoblox = ReactRoblox,
	controls = { text = "Play", enabled = true },
}, function(props)
	return React.createElement(Button, {
		text = props.controls.text,
		enabled = props.controls.enabled,
		onClick = function()
			print("clicked")
		end,
	})
end)

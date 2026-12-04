local ReplicatedStorage = game:GetService("ReplicatedStorage")

local React = require(ReplicatedStorage.Packages.React)

local function App()
	return React.createElement("ScreenGui", { ResetOnSpawn = false, IgnoreGuiInset = true })
end

return App

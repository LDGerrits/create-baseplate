local ReplicatedStorage = game:GetService("ReplicatedStorage")

local React = require(ReplicatedStorage.Packages.React)

-- The game's UI root: one ScreenGui, kept across respawns, holding every screen. Add a feature's
-- screen here from its client folder: `require(script.Parent.Parent.features.shop.ShopPanel)`.
local function App()
	return React.createElement("ScreenGui", { ResetOnSpawn = false })
end

return App

local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Vide = require(ReplicatedStorage.Packages.Vide)

local create = Vide.create

-- The game's UI root: one ScreenGui, kept across respawns, holding every screen. Add a feature's
-- screen here from its client folder: `require(script.Parent.Parent.features.shop.ShopPanel)`.
local function App()
	return create("ScreenGui")({
		Name = "App",
		ResetOnSpawn = false,
	})
end

return App

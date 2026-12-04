local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Vide = require(ReplicatedStorage.Packages.Vide)

local create = Vide.create

local function App()
	return create("ScreenGui")({
		Name = "App",
		ResetOnSpawn = false,
		IgnoreGuiInset = true,
	})
end

return App

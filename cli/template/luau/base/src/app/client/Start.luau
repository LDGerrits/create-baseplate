local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local Loader = require(ReplicatedStorage.Shared.platform.loader.Loader)
local Vide = require(ReplicatedStorage.Packages.Vide)

local App = require(script.Parent.App)

local Start = {}

-- Starts every module named …Controller in the client's layers, platform first, then game, then
-- features, then mounts the UI. Client code is cloned into each player at runtime, so its layers
-- are beside `app`.
function Start.start()
	Loader.SpawnAll(Loader.LoadLayers(script.Parent.Parent, Loader.MatchesName("Controller$")), "start")

	-- In Studio, Vide checks for mistakes and gives readable errors; live servers skip that cost.
	Vide.strict = RunService:IsStudio()
	Vide.mount(App, Players.LocalPlayer:WaitForChild("PlayerGui"))
end

return Start

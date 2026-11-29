local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local Loader = require(ReplicatedStorage.Shared.platform.loader.Loader)
local Vide = require(ReplicatedStorage.Packages.Vide)

local App = require(script.Parent.App)

local Start = {}

function Start.start()
	-- Every module named …Controller in the client's layers, lower layers first.
	Loader.SpawnAll(Loader.LoadLayers(script.Parent.Parent, Loader.MatchesName("Controller$")), "start")

	-- In Studio, Vide checks for mistakes and gives readable errors; live servers skip that cost.
	Vide.strict = RunService:IsStudio()
	local playerGui = Players.LocalPlayer:WaitForChild("PlayerGui")
	Vide.mount(App, playerGui)
end

return Start

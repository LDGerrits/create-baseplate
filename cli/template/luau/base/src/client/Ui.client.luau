local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local App = require(script.Parent.App)
local Vide = require(ReplicatedStorage.Packages.Vide)

Vide.strict = RunService:IsStudio()
Vide.mount(App, Players.LocalPlayer:WaitForChild("PlayerGui"))

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

-- React reads this flag once, when it first loads. In Studio, React checks hooks and keys and gives
-- readable errors; live servers skip that cost.
-- selene: allow(global_usage) -- react-lua reads its dev flag from _G
_G.__DEV__ = RunService:IsStudio()

local Loader = require(ReplicatedStorage.Shared.platform.loader.Loader)
local React = require(ReplicatedStorage.Packages.React)
local ReactRoblox = require(ReplicatedStorage.Packages.ReactRoblox)

local App = require(script.Parent.App)

local Start = {}

-- Starts every module named …Controller in the client's layers, platform first, then game, then
-- features, then mounts the UI. Client code is cloned into each player at runtime, so its layers
-- are beside `app`.
function Start.start()
	Loader.SpawnAll(Loader.LoadLayers(script.Parent.Parent, Loader.MatchesName("Controller$")), "start")

	local playerGui = Players.LocalPlayer:WaitForChild("PlayerGui")
	local root = ReactRoblox.createRoot(Instance.new("Folder"))
	root:render(
		React.createElement(React.StrictMode, nil, ReactRoblox.createPortal(React.createElement(App), playerGui))
	)
end

return Start

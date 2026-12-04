local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

-- selene: allow(global_usage) -- react-lua reads its dev flag from _G once, when it first loads
_G.__DEV__ = RunService:IsStudio()

local App = require(script.Parent.App)
local React = require(ReplicatedStorage.Packages.React)
local ReactRoblox = require(ReplicatedStorage.Packages.ReactRoblox)
local Rem = require(script.Parent.Parent.platform.ui.Rem)

local e = React.createElement

ReactRoblox.createRoot(Instance.new("Folder")):render(e(React.StrictMode, nil, {
	Rem = e(Rem.Provider, nil, {
		App = ReactRoblox.createPortal(e(App), Players.LocalPlayer:WaitForChild("PlayerGui")),
	}),
}))

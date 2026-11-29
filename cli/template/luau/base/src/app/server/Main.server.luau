local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")

local Loader = require(ReplicatedStorage.Shared.platform.loader.Loader)

-- Starts every module named …Service in the server's layers, platform first, then game, then features.
Loader.SpawnAll(Loader.LoadLayers(ServerScriptService, Loader.MatchesName("Service$")), "start")

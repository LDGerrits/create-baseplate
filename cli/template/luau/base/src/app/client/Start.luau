local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Loader = require(ReplicatedStorage.Shared.platform.loader.Loader)

local Start = {}

-- Starts every module named …Controller in the client's layers, platform first, then game, then
-- features. Client code is cloned into each player at runtime, so its layers are beside `app`.
function Start.start()
	Loader.SpawnAll(Loader.LoadLayers(script.Parent.Parent, Loader.MatchesName("Controller$")), "start")
end

return Start

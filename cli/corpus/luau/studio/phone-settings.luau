--!nocheck
-- Runs as a Studio plugin, whose own API the types of the game leave out.
local simulator = game:GetService("StudioDeviceSimulatorService")
local before = simulator:GetSimulatorStateAsync("Performance").Values
before.device = simulator:GetDeviceAsync()
before.orientation = simulator:GetOrientationAsync().Name
return game:GetService("HttpService"):JSONEncode(before)

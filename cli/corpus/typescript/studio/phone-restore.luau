--!nocheck
-- Runs as a Studio plugin, whose own API the types of the game leave out.
local before = game:GetService("HttpService"):JSONDecode([[the line you kept]])
local simulator = game:GetService("StudioDeviceSimulatorService")
local function set(control)
	pcall(function()
		simulator:SetSimulatorControlAsync("Performance", control, before[control])
	end)
end
pcall(function()
	simulator:SetOrientationAsync(Enum.ScreenOrientation[before.orientation])
end)
set("memory-load")
if before.device == "default" then
	set("memory-mode")
	simulator:StopSimulationAsync()
else
	simulator:SetDeviceAsync(before.device)
	task.wait(0.5)
	set("memory-tier")
	set("memory-mode")
end
local now = simulator:GetSimulatorStateAsync("Performance").Values
now.device = simulator:GetDeviceAsync()
now.orientation = simulator:GetOrientationAsync().Name
return game:GetService("HttpService"):JSONEncode(now)

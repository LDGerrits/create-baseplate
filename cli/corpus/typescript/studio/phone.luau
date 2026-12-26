--!nocheck
-- Runs as a Studio plugin, whose own API the types of the game leave out.
local simulator = game:GetService("StudioDeviceSimulatorService")
local function set(control, value)
	simulator:SetSimulatorControlAsync("Performance", control, value)
end
simulator:SetDeviceAsync("samsung_galaxy_a06")
task.wait(0.5)
simulator:SetOrientationAsync(Enum.ScreenOrientation.LandscapeLeft)
set("memory-mode", "Manual")
set("memory-tier", "2 GB")
set("memory-load", "High")
return simulator:GetDeviceAsync()

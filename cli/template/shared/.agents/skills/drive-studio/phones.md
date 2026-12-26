# A phone in Studio

Studio's Device Simulator gives the game a phone's screen, touch, graphics quality and memory. Set it before you start the playtest. It doesn't slow the processor: the frame rate stays this computer's, so for what scripts take, measure as the `improve-performance` skill says. A real phone has the last word, so say what you simulated, and ask the user to look on one before a decision hangs on it.

## Before the playtest

Run both blocks with `execute_luau` on `Edit`. The first returns the settings as they are: keep that line, and don't run it again while the phone is on.

```luau
local simulator = game:GetService("StudioDeviceSimulatorService")
local before = simulator:GetSimulatorStateAsync("Performance").Values
before.device = simulator:GetDeviceAsync()
before.orientation = simulator:GetOrientationAsync().Name
return game:GetService("HttpService"):JSONEncode(before)
```

The second picks a weak phone, with other apps using much of its memory.

```luau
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
```

## Play

`start_stop_play`, play, and look with `screen_capture`. On the `Client`, `Stats` says what drawing a frame takes (`RenderCPUFrameTime`, `RenderGPUFrameTime`, in seconds) and how much there is to draw (`SceneDrawcallCount`, `SceneTriangleCount`). Little memory does one thing: with `StreamingEnabled`, less of the map stays around the player. So look for what is missing, and for code that expects it to be there.

## Put it back

Stop the playtest and put the settings back, also when you give up halfway: they are the user's, and Studio keeps them for every place and after a restart. Fill in the line you kept. A step that doesn't apply, such as the orientation of a laptop, is skipped, so compare what this returns with that line. A resolution or pixel density the user set by hand is the one thing that doesn't come back.

```luau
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
```

## More

`simulator:GetDeviceListAsync()` lists the other devices, and `GetSimulatorStateAsync("Performance").Options["memory-tier"]` how much memory the chosen one can have. For anything else, such as a tablet beside a phone, or when a call here fails, load Roblox's skill `rbx-device-simulator-lua`. It is long: its headings say which part you need.

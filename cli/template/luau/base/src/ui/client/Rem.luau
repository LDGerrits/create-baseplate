local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Workspace = game:GetService("Workspace")

local Vide = require(ReplicatedStorage.Packages.Vide)

local BASE_REM = 16
local BASE_RESOLUTION = Vector2.new(1920, 1080)

local function remFor(viewport: Vector2): number
	local scale = math.min(viewport.X / BASE_RESOLUTION.X, viewport.Y / BASE_RESOLUTION.Y)
	return math.max(8, math.round(BASE_REM * if scale < 1 then (1 + scale) / 2 else scale))
end

local rem = Vide.source(BASE_REM)

local resized: RBXScriptConnection?

local function follow()
	if resized then
		resized:Disconnect()
	end

	local camera = Workspace.CurrentCamera
	if not camera then
		return
	end

	local function update()
		rem(remFor(camera.ViewportSize))
	end

	update()
	resized = camera:GetPropertyChangedSignal("ViewportSize"):Connect(update)
end

follow()
Workspace:GetPropertyChangedSignal("CurrentCamera"):Connect(follow)

return function(units: number): number
	return units * rem()
end

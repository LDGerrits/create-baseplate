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

local camera = Workspace.CurrentCamera
if camera then
	local function follow()
		rem(remFor(camera.ViewportSize))
	end

	follow()
	camera:GetPropertyChangedSignal("ViewportSize"):Connect(follow)
end

return function(units: number): number
	return units * rem()
end

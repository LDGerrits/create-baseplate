-- no-story: a provider and a hook.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Workspace = game:GetService("Workspace")

local React = require(ReplicatedStorage.Packages.React)

local BASE_REM = 16
local BASE_RESOLUTION = Vector2.new(1920, 1080)

local function remFor(viewport: Vector2): number
	local scale = math.min(viewport.X / BASE_RESOLUTION.X, viewport.Y / BASE_RESOLUTION.Y)
	return math.max(8, math.round(BASE_REM * if scale < 1 then (1 + scale) / 2 else scale))
end

local RemContext = React.createContext(BASE_REM)

local function Provider(props: { children: React.ReactNode? })
	local rem, setRem = React.useState(BASE_REM)

	React.useEffect(function()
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
				setRem(remFor(camera.ViewportSize))
			end

			update()
			resized = camera:GetPropertyChangedSignal("ViewportSize"):Connect(update)
		end

		follow()
		local swapped = Workspace:GetPropertyChangedSignal("CurrentCamera"):Connect(follow)

		return function()
			swapped:Disconnect()

			if resized then
				resized:Disconnect()
			end
		end
	end, {})

	return React.createElement(RemContext.Provider, { value = rem }, props.children)
end

local function useRem(): (number) -> number
	local rem = React.useContext(RemContext)

	return function(units)
		return units * rem
	end
end

return {
	Provider = Provider,
	useRem = useRem,
}

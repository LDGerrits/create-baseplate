--!strict
-- Finds and starts the game's services and controllers by name, so a new one starts without being
-- listed anywhere: the entry scripts load every module named …Service (server) or …Controller
-- (client) in the layers, then call each one's start. Lower layers load and start first (platform,
-- then game, then features), and within a layer by path, so the order is the same on every run.

local Loader = {}

export type Predicate = (module: ModuleScript) -> boolean
export type Loaded = { name: string, module: any }

-- The layers in the order they load: each may only require those before it.
local LAYERS = { "platform", "game", "features" }

-- A predicate for the modules whose name matches a Lua pattern, such as "Service$".
function Loader.MatchesName(pattern: string): Predicate
	return function(module: ModuleScript): boolean
		return string.match(module.Name, pattern) ~= nil
	end
end

-- Requires every ModuleScript under `parent` that `predicate` accepts, in order of its path.
function Loader.LoadDescendants(parent: Instance, predicate: Predicate?): { Loaded }
	local found: { ModuleScript } = {}
	for _, descendant in parent:GetDescendants() do
		if descendant:IsA("ModuleScript") and (predicate == nil or predicate(descendant)) then
			table.insert(found, descendant)
		end
	end
	table.sort(found, function(a: ModuleScript, b: ModuleScript): boolean
		return a:GetFullName() < b:GetFullName()
	end)
	local loaded: { Loaded } = {}
	for _, module in found do
		local exports = require(module) :: any -- a module found at run time has no type to check against
		table.insert(loaded, { name = module:GetFullName(), module = exports })
	end
	return loaded
end

-- LoadDescendants for each layer folder `parent` holds: platform, then game, then features.
function Loader.LoadLayers(parent: Instance, predicate: Predicate?): { Loaded }
	local loaded: { Loaded } = {}
	for _, layer in LAYERS do
		local folder = parent:FindFirstChild(layer)
		if folder ~= nil then
			for _, entry in Loader.LoadDescendants(folder, predicate) do
				table.insert(loaded, entry)
			end
		end
	end
	return loaded
end

-- Calls `method` on each loaded module that has it, in order, each in its own thread, so one that
-- errors or yields doesn't hold up the rest.
function Loader.SpawnAll(loaded: { Loaded }, method: string)
	for _, entry in loaded do
		local start = entry.module[method]
		if type(start) == "function" then
			task.spawn(start, entry.module)
		end
	end
end

return Loader

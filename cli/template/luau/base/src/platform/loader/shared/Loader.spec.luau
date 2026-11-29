local ReplicatedStorage = game:GetService("ReplicatedStorage")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local describe = JestGlobals.describe
local expect = JestGlobals.expect
local it = JestGlobals.it

local Loader = require(script.Parent.Loader)

-- A folder of modules at these paths, each of which adds its name to its `started` when it starts.
local function layers(paths: { string }): Folder
	local root = Instance.new("Folder")
	for _, path in paths do
		local parent: Instance = root
		local parts = string.split(path, "/")
		for index = 1, #parts - 1 do
			parent = parent:FindFirstChild(parts[index])
				or (function()
					local folder = Instance.new("Folder")
					folder.Name = parts[index]
					folder.Parent = parent
					return folder
				end)()
		end
		local module = Instance.new("ModuleScript")
		module.Name = parts[#parts]
		module.Source = `return \{ start = function(self) table.insert(self.started, "{module.Name}") end \}`
		module.Parent = parent
	end
	return root
end

describe("Loader", function()
	it("starts the matching modules, lower layers first and by path within one", function()
		local root = layers({
			"features/shop/ShopService",
			"features/bank/BankService",
			"features/shop/ShopConfig",
			"game/playerdata/PlayerDataService",
			"platform/sound/SoundService",
		})
		local loaded = Loader.LoadLayers(root, Loader.MatchesName("Service$"))
		local started = {}
		for _, entry in loaded do
			entry.module.started = started
		end
		Loader.SpawnAll(loaded, "start")
		expect(started).toEqual({ "SoundService", "PlayerDataService", "BankService", "ShopService" })
	end)

	it("matches names by Lua pattern", function()
		local matches = Loader.MatchesName("Controller$")
		local module = Instance.new("ModuleScript")
		module.Name = "ShopController"
		expect(matches(module)).toBe(true)
		module.Name = "ShopController.spec"
		expect(matches(module)).toBe(false)
	end)
end)

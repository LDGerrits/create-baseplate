--!strict
-- Opens a built place and checks the code the type checker, linter and tests never see: scripts
-- that come from the world, and `require(<asset id>)` anywhere outside the packages. The world is
-- the map, lighting and placed models; code belongs in src/ (a component bound to a tag, say).
-- Syncback writes a Script placed in Studio into world/ as a .luau file, or keeps it inside a
-- model's .rbxm, and nothing checks it there. `require(123456)` loads a Roblox asset's code, which
-- is how a free model hides a backdoor.
--
-- A multi-place game's shared world, ../common/world from a place's folder, is checked too.
--
-- Usage: lune run scripts/check-world <place.rbxl> [world folder, default world]

local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")

type Instance = roblox.Instance

local placePath = process.args[1]
if placePath == nil then
	print("usage: lune run scripts/check-world <place.rbxl> [world folder]")
	process.exit(2)
end
local worldPaths = if process.args[2] ~= nil then { process.args[2] } else { "world" }
if process.args[2] == nil and fs.isDir("../common/world") and fs.isDir("../../projects") then
	table.insert(worldPaths, "../common/world")
end

local PACKAGES = { Packages = true, DevPackages = true, ServerPackages = true }
local SCRIPT_CLASSES = { Script = true, LocalScript = true, ModuleScript = true }

local WHY =
	"Code belongs in src/, where the type checker, linter and tests see it: move it there (a component bound to a tag does what a script on a part did), and keep the world to the map, lighting and models."

local problems: { string } = {}

local function inPackages(instance: Instance): boolean
	local current: Instance? = instance
	while current ~= nil do
		if PACKAGES[current.Name] then
			return true
		end
		current = current.Parent
	end
	return false
end

-- require(<number>) loads a Roblox asset's code, whoever published it.
local game = roblox.deserializePlace(fs.readFile(placePath))
for _, descendant in game:GetDescendants() do
	if not descendant:IsA("LuaSourceContainer") or inPackages(descendant) then
		continue
	end
	local source = (descendant :: any).Source :: string
	if string.find(source, "%f[%w_]require%s*%(%s*%-?%d") then
		table.insert(
			problems,
			`{descendant:GetFullName()} requires a Roblox asset by its ID, which runs code nobody here wrote or checked. Require a module in the game instead.`
		)
	end
end

local function scriptClassIn(value: any): string?
	if type(value) ~= "table" then
		return nil
	end
	for key, child in value do
		if (key == "$className" or key == "className") and SCRIPT_CLASSES[child] then
			return child
		end
		local found = scriptClassIn(child)
		if found ~= nil then
			return found
		end
	end
	return nil
end

local function scan(folder: string)
	for _, name in fs.readDir(folder) do
		local file = `{folder}/{name}`
		if fs.isDir(file) then
			scan(file)
		elseif string.match(name, "%.luau?$") then
			table.insert(problems, `{file} is a script in the world. {WHY}`)
		elseif string.match(name, "%.rbxmx?$") then
			local ok, roots = pcall(function()
				return roblox.deserializeModel(fs.readFile(file))
			end)
			if not ok then
				table.insert(problems, `{file} can't be read as a model, so its scripts can't be checked: {roots}`)
				continue
			end
			for _, root in roots :: { Instance } do
				local candidates = root:GetDescendants()
				table.insert(candidates, root)
				for _, candidate in candidates do
					if candidate:IsA("LuaSourceContainer") then
						table.insert(problems, `{file} holds the script {candidate:GetFullName()}. {WHY}`)
					end
				end
			end
		elseif string.match(name, "%.json$") then
			local ok, decoded = pcall(function()
				return serde.decode("json", fs.readFile(file))
			end)
			local class = if ok then scriptClassIn(decoded) else nil
			if class ~= nil then
				table.insert(problems, `{file} makes a {class} in the world. {WHY}`)
			end
		end
	end
end

for _, worldPath in worldPaths do
	if fs.isDir(worldPath) then
		scan(worldPath)
	end
end

if #problems > 0 then
	for _, problem in problems do
		print(`✗ {problem}`)
	end
	process.exit(1)
end

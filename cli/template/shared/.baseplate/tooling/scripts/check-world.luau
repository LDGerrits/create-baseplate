--!strict
-- Opens a built place and checks the code the type checker, linter and tests never see: scripts
-- that come from the world, and `require(<asset id>)` anywhere outside the packages. The world is
-- the map, lighting and placed models; code belongs in src/ (a component bound to a tag, say).
-- Syncback writes a Script placed in Studio into world/ as a .luau file, or keeps it inside a
-- model's .rbxm, and nothing checks it there. `require(123456)` loads a Roblox asset's code, which
-- is how a free model hides a backdoor.
--
-- It also checks the map for what an agent's build script gets wrong and nobody sees until playing:
-- the same part or model built twice in one place (a script run again), parts that fall when the game
-- starts (not anchored, nor joined to an anchored part), and parts below the height Roblox deletes
-- anything at. A part meant to move by physics gets the attribute Physics = true, on it or a model
-- around it.
--
-- A multi-place game's shared world, ../common/world from a place's folder, is checked too.
--
-- Usage: lune run .baseplate/tooling/scripts/check-world <place.rbxl> [world folder, default world]

local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")

type Instance = roblox.Instance

local placePath = process.args[1]
if placePath == nil then
	print("usage: lune run .baseplate/tooling/scripts/check-world <place.rbxl> [world folder]")
	process.exit(2)
end
local worldPaths: { string } = if process.args[2] ~= nil then { process.args[2] } else { "world" }
if process.args[2] == nil and fs.isDir("../common/world") and fs.isDir("../../projects") then
	table.insert(worldPaths, "../common/world")
end

local PACKAGES = { Packages = true, DevPackages = true, ServerPackages = true }
local SCRIPT_CLASSES = { Script = true, LocalScript = true, ModuleScript = true }

local WHY =
	"Code belongs in src/, where the type checker, linter and tests see it: move it there (a component bound to a tag does what a script on a part did), and keep the world to the map, lighting and models."

-- A build script that ran twice makes a problem of every part: this many of one kind say enough.
local SHOWN = 10

local kinds: { { name: string, problems: { string } } } = {}

local function report(name: string, problem: string)
	for _, kind in kinds do
		if kind.name == name then
			table.insert(kind.problems, problem)
			return
		end
	end
	table.insert(kinds, { name = name, problems = { problem } })
end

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

local game = roblox.deserializePlace(fs.readFile(placePath))
for _, descendant in game:GetDescendants() do
	if not descendant:IsA("LuaSourceContainer") or inPackages(descendant) then
		continue
	end
	local source = (descendant :: any).Source :: string
	if string.find(source, "%f[%w_]require%s*%(%s*%-?%d") then
		report(
			"scripts that require an asset by its ID",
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
			report("scripts in the world", `{file} is a script in the world. {WHY}`)
		elseif string.match(name, "%.rbxmx?$") then
			local ok, roots = pcall(function()
				return roblox.deserializeModel(fs.readFile(file))
			end)
			if not ok then
				report(
					"models that can't be read",
					`{file} can't be read as a model, so its scripts can't be checked: {roots}`
				)
				continue
			end
			for _, root in roots :: { Instance } do
				local candidates = root:GetDescendants()
				table.insert(candidates, root)
				for _, candidate in candidates do
					if candidate:IsA("LuaSourceContainer") then
						report("scripts in the world", `{file} holds the script {candidate:GetFullName()}. {WHY}`)
					end
				end
			end
		elseif string.match(name, "%.json$") then
			local ok, decoded = pcall(function()
				return serde.decode("json", fs.readFile(file))
			end)
			local class = if ok then scriptClassIn(decoded) else nil
			if class ~= nil then
				report("scripts in the world", `{file} makes a {class} in the world. {WHY}`)
			end
		end
	end
end

for _, worldPath in worldPaths do
	if fs.isDir(worldPath) then
		scan(worldPath)
	end
end

-- The map. Workspace.Camera holds Studio's own previews, which never reach world/.
local workspace = game:GetService("Workspace")
local mapParts: { Instance } = {}
for _, descendant in workspace:GetDescendants() do
	if descendant:IsA("BasePart") and not descendant:IsA("Terrain") then
		local camera = descendant:FindFirstAncestorOfClass("Camera")
		if camera == nil then
			table.insert(mapParts, descendant)
		end
	end
end

local function round(value: number): string
	return string.format("%.2f", value)
end

local function partKey(part: any): string
	local position, size = part.CFrame.Position, part.Size
	local look = part.CFrame.LookVector
	return `{part.ClassName}:{round(position.X)},{round(position.Y)},{round(position.Z)}:{round(size.X)},{round(size.Y)},{round(
		size.Z
	)}:{round(look.X)},{round(look.Y)},{round(look.Z)}`
end

local function shape(instance: Instance): string?
	if instance:IsA("BasePart") then
		return partKey(instance)
	end
	if not instance:IsA("Model") and not instance:IsA("Folder") then
		return nil
	end
	local keys = {}
	for _, descendant in instance:GetDescendants() do
		if descendant:IsA("BasePart") then
			table.insert(keys, partKey(descendant))
		end
	end
	if #keys == 0 then
		return nil
	end
	table.sort(keys)
	return `{instance.ClassName}[{table.concat(keys, ";")}]`
end

local function findDuplicates(parent: Instance)
	local seen: { [string]: Instance } = {}
	for _, child in parent:GetChildren() do
		if child:IsA("Camera") then
			continue
		end
		local key = shape(child)
		if key ~= nil then
			local first = seen[key]
			if first then
				report(
					"copies in the same place",
					`{child:GetFullName()} is a copy of {first:GetFullName()} in the same place, as when a build script runs twice: delete one in Studio and run mise run save.`
				)
			else
				seen[key] = child
			end
		end
		if child:IsA("Model") or child:IsA("Folder") then
			findDuplicates(child)
		end
	end
end
findDuplicates(workspace)

local function physicsAllowed(part: Instance): boolean
	local current: Instance? = part
	while current ~= nil and current ~= workspace do
		if current:GetAttribute("Physics") == true or current:FindFirstChildOfClass("Humanoid") ~= nil then
			return true
		end
		current = current.Parent
	end
	return false
end

-- Assemblies: parts joined by welds, joints or constraints move together, and stay put when one is anchored.
local root: { [Instance]: Instance } = {}
local function find(part: Instance): Instance
	local parent = root[part] or part
	if parent ~= part then
		parent = find(parent)
		root[part] = parent
	end
	return parent
end
local function join(a: any, b: any)
	if a == nil or b == nil or not a:IsA("BasePart") or not b:IsA("BasePart") then
		return
	end
	local ra, rb = find(a), find(b)
	if ra ~= rb then
		root[ra] = rb
	end
end
local function read(instance: any, property: string): any
	local ok, value = pcall(function()
		return instance[property]
	end)
	return if ok then value else nil
end
for _, descendant in workspace:GetDescendants() do
	if
		descendant:IsA("JointInstance")
		or descendant:IsA("WeldConstraint")
		or descendant:IsA("NoCollisionConstraint")
	then
		join(read(descendant, "Part0"), read(descendant, "Part1"))
	elseif descendant:IsA("Constraint") then
		local a0, a1 = read(descendant, "Attachment0"), read(descendant, "Attachment1")
		join(a0 and a0.Parent, a1 and a1.Parent)
	end
end

local anchored: { [Instance]: boolean } = {}
local loose: { [Instance]: { Instance } } = {}
local fallen = read(workspace, "FallenPartsDestroyHeight") or -500
for _, part in mapParts do
	local group = find(part)
	if (part :: any).Anchored then
		anchored[group] = true
	elseif not physicsAllowed(part) then
		loose[group] = loose[group] or {}
		table.insert(loose[group], part)
	end
	if (part :: any).CFrame.Position.Y < fallen then
		report(
			"parts below Workspace.FallenPartsDestroyHeight",
			`{part:GetFullName()} is below Workspace.FallenPartsDestroyHeight ({fallen}), so Roblox deletes it when the game starts: move it up in Studio and run mise run save.`
		)
	end
end
for group, parts in loose do
	if not anchored[group] then
		local more = if #parts > 1 then ` and {#parts - 1} part(s) joined to it` else ""
		report(
			"parts that fall",
			`{parts[1]:GetFullName()}{more} isn't anchored or joined to an anchored part, so it falls when the game starts: anchor it in Studio and run mise run save (or, if it should move by physics, set the attribute Physics = true on it or its model).`
		)
	end
end

for _, kind in kinds do
	for index = 1, math.min(#kind.problems, SHOWN) do
		print(`✗ {kind.problems[index]}`)
	end
	if #kind.problems > SHOWN then
		print(`… {#kind.problems - SHOWN} more {kind.name}`)
	end
end
if #kinds > 0 then
	process.exit(1)
end

--!strict
-- Lists what a place holds that neither the code nor world/ maps, which syncback would drop. The
-- map says, per service and folder, who owns it: "world" (syncback writes it to world/), "code"
-- (Rojo serves it from src/) or a table of the children it names (its "$rest" says who owns the others). Prints one tab-separated line
-- per unmapped instance: its full name, its class and how many instances it holds. It also prints
-- "duplicate", a full name and a count for each name that children of a mapped service or folder share,
-- which syncback can't write, since each child is a file named after it. (A Folder further down with such
-- names it writes as one file.) A service the map doesn't name prints "setting", the property and its value
-- for each one that isn't Roblox's default.
--
-- With a third argument it moves such children into a Folder, where that changes nothing but their path,
-- writes the place file again, and prints "grouped", the Folder's full name, how many and their name. The
-- argument is JSON: the Folders this place got before ("own"), and those it may not make ("taken"), each
-- as "workspace/partgroup".
--
-- Usage: lune run .baseplate/tooling/scripts/world-scan <place.rbxl> <map.json> [<groups>]

local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")

type Instance = roblox.Instance
type Node = "world" | "code" | { [string]: Node }

-- Services whose content people place by hand. The others hold what Roblox makes itself
-- (TextChatService's configurations) or nothing worth keeping.
local CONTENT_SERVICES = {
	"LocalizationService",
	"MaterialService",
	"ReplicatedFirst",
	"ReplicatedStorage",
	"ServerScriptService",
	"ServerStorage",
	"SoundService",
	"StarterGui",
	"StarterPack",
	"StarterPlayer",
	"Teams",
}

-- Elsewhere a Folder in between can matter: Lighting and Teams, for one, only look at their children.
local GROUPING_SERVICES = { "ReplicatedStorage", "ServerStorage", "Workspace" }

local placePath, mapPath, groupsJson = process.args[1], process.args[2], process.args[3]
if placePath == nil or mapPath == nil then
	print("usage: lune run .baseplate/tooling/scripts/world-scan <place.rbxl> <map.json> [<groups>]")
	process.exit(2)
end

local game = roblox.deserializePlace(fs.readFile(placePath))
local map = serde.decode("json", fs.readFile(mapPath)) :: { [string]: Node }
local grouping = groupsJson ~= nil
local groups: { own: { string }, taken: { string } } = if groupsJson ~= nil
	then serde.decode("json", groupsJson)
	else { own = {}, taken = {} }
local moved = false

local function report(instance: Instance)
	print(`{instance:GetFullName()}\t{instance.ClassName}\t{#instance:GetDescendants()}`)
end

-- Differs in every place, and says nothing about the game.
local OWN_PROPERTIES = { "HistoryId", "Name", "SourceAssetId", "UniqueId" }

local database = roblox.getReflectionDatabase()

local function settings(service: Instance)
	local class = database:GetClass(service.ClassName)
	if class == nil then
		return
	end
	local changed: { string } = {}
	for name, default in class.DefaultProperties do
		if table.find(OWN_PROPERTIES, name) ~= nil then
			continue
		end
		local read, value = pcall(function()
			return (service :: any)[name]
		end)
		if read and value ~= nil and tostring(value) ~= tostring(default) then
			table.insert(changed, `setting\t{service.ClassName}.{name}\t{value}`)
		end
	end
	table.sort(changed)
	for _, line in changed do
		print(line)
	end
end

local function serviceOf(instance: Instance): string
	local at = instance
	while at.Parent ~= nil and at.Parent.ClassName ~= "DataModel" do
		at = at.Parent :: Instance
	end
	return at.Name
end

-- Rojo compares file names as Windows and macOS do: Rock and rock are one file.
local function named(parent: Instance, name: string): { Instance }
	local found: { Instance } = {}
	for _, child in parent:GetChildren() do
		if string.lower(child.Name) == string.lower(name) then
			table.insert(found, child)
		end
	end
	return found
end

local function folderIn(parent: Instance, name: string): Instance
	local folder = roblox.Instance.new("Folder")
	folder.Name = name
	folder.Parent = parent
	return folder
end

-- The name must come out the same at each pull of a place, or its parts would count as deleted and added.
local function groupIn(parent: Instance, name: string): Instance
	local start = string.lower(`{parent.Name}/{name}Group`)
	for _, own in groups.own do
		local rest = string.sub(own, #start + 1)
		if string.sub(own, 1, #start) == start and string.match(rest, "^%d*$") ~= nil then
			local candidate = `{name}Group{rest}`
			local there = named(parent, candidate)
			if #there == 0 or (#there == 1 and there[1].ClassName == "Folder") then
				return there[1] or folderIn(parent, candidate)
			end
		end
	end
	local number = 1
	while true do
		local candidate = if number == 1 then `{name}Group` else `{name}Group{number}`
		local there = named(parent, candidate)
		if #there == 1 and there[1].ClassName == "Folder" then
			return there[1]
		elseif #there == 0 and table.find(groups.taken, string.lower(`{parent.Name}/{candidate}`)) == nil then
			return folderIn(parent, candidate)
		end
		number += 1
	end
end

local function duplicates(instance: Instance)
	local children: { [string]: { Instance } } = {}
	local keys: { string } = {}
	for _, child in instance:GetChildren() do
		local key = string.lower(child.Name)
		if children[key] == nil then
			children[key] = {}
			table.insert(keys, key)
		end
		table.insert(children[key], child)
	end
	table.sort(keys)
	for _, key in keys do
		local same = children[key]
		if #same < 2 then
			continue
		end
		local spellings: { string } = {}
		local movable: { Instance } = {}
		for _, child in same do
			if table.find(spellings, child.Name) == nil then
				table.insert(spellings, child.Name)
			end
			if child.ClassName ~= "Terrain" and child.ClassName ~= "Camera" then
				table.insert(movable, child)
			end
		end
		table.sort(spellings)
		local spelled = table.concat(spellings, " and ")
		if grouping and #movable >= #same - 1 and table.find(GROUPING_SERVICES, serviceOf(instance)) ~= nil then
			local group = groupIn(instance, spellings[1])
			for _, child in movable do
				child.Parent = group
			end
			moved = true
			print(`grouped\t{group:GetFullName()}\t{#movable}\t{spelled}`)
		else
			print(`duplicate\t{instance:GetFullName()}.{spelled}\t{#same}`)
		end
	end
end

local function walk(instance: Instance, node: { [string]: Node })
	for _, child in instance:GetChildren() do
		local named = node[child.Name] or node["$rest"]
		if named == "world" then
			duplicates(child)
			continue
		elseif named == "code" then
			continue
		elseif type(named) == "table" then
			walk(child, named :: { [string]: Node })
		else
			report(child)
		end
	end
end

for _, service in game:GetChildren() do
	local node = map[service.Name]
	if node == "world" or (type(node) == "table" and node["$rest"] == "world") then
		duplicates(service)
	elseif node == nil then
		settings(service)
	end
	if table.find(CONTENT_SERVICES, service.Name) == nil then
		-- A project file may set such a service's properties; what it holds is still Roblox's.
		continue
	elseif type(node) == "table" then
		walk(service, node :: { [string]: Node })
	elseif node == nil then
		for _, child in service:GetChildren() do
			report(child)
		end
	end
end
if moved then
	fs.writeFile(placePath, roblox.serializePlace(game, string.sub(placePath, -6) == ".rbxlx"))
end

--!strict
-- Lists what a place holds that neither the code nor world/ maps, which syncback would drop. The
-- map says, per service and folder, who owns it: "world" (syncback writes it to world/), "code"
-- (Rojo serves it from src/) or a table of the children it names (its "$rest" says who owns the others). Prints one tab-separated line
-- per unmapped instance: its full name, its class and how many instances it holds. It also prints
-- "duplicate", a full name and a count for each name shared by children of the world's folders,
-- which syncback can't write, since each child is a file named after it. A service the map doesn't name
-- prints "setting", the property and its value for each one that isn't Roblox's default.
--
-- Usage: lune run .baseplate/tooling/scripts/world-scan <place.rbxl> <map.json>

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

local placePath, mapPath = process.args[1], process.args[2]
if placePath == nil or mapPath == nil then
	print("usage: lune run .baseplate/tooling/scripts/world-scan <place.rbxl> <map.json>")
	process.exit(2)
end

local game = roblox.deserializePlace(fs.readFile(placePath))
local map = serde.decode("json", fs.readFile(mapPath)) :: { [string]: Node }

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

local function duplicates(instance: Instance)
	-- Rojo compares file names as Windows and macOS do: Rock and rock are one file.
	local names: { [string]: { string } } = {}
	for _, child in instance:GetChildren() do
		local key = string.lower(child.Name)
		names[key] = names[key] or {}
		table.insert(names[key], child.Name)
	end
	for _, same in names do
		if #same > 1 then
			local spellings: { string } = {}
			for _, name in same do
				if table.find(spellings, name) == nil then
					table.insert(spellings, name)
				end
			end
			print(`duplicate\t{instance:GetFullName()}.{table.concat(spellings, " and ")}\t{#same}`)
		end
	end
	for _, child in instance:GetChildren() do
		if child.ClassName == "Folder" then
			duplicates(child)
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

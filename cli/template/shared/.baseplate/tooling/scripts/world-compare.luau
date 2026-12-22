--!strict
-- Compares the place Studio saved with the place built from world/ after the sync, and lists what the
-- second lacks, as tab-separated lines:
--
--   lost       a full name, its class and how many instances it holds
--   extra      a full name and its class: only the build has it
--   changed    a full name with the property, attribute or tags, the saved value and the build's
--   unchecked  how many instances had their properties compared, and how many there are, when time ran out
--
-- It looks only at what the world owns, by the map world-scan takes, and skips what the project
-- file's syncbackRules leave out.
--
-- Usage: lune run .baseplate/tooling/scripts/world-compare <saved.rbxl> <built.rbxl> <map.json> <project.json>

local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")

type Instance = roblox.Instance
type Node = "world" | "code" | { [string]: Node }
type Rules = { ignoreProperties: { [string]: { string } }?, ignoreTrees: { string }? }

local SECONDS = 10
local SHOWN = 60

local savedPath, builtPath, mapPath, projectPath = process.args[1], process.args[2], process.args[3], process.args[4]
if savedPath == nil or builtPath == nil or mapPath == nil or projectPath == nil then
	print(
		"usage: lune run .baseplate/tooling/scripts/world-compare <saved.rbxl> <built.rbxl> <map.json> <project.json>"
	)
	process.exit(2)
end

local saved = roblox.deserializePlace(fs.readFile(savedPath))
local built = roblox.deserializePlace(fs.readFile(builtPath))
local map = serde.decode("json", fs.readFile(mapPath)) :: { [string]: Node }
local rules = (serde.decode("json", fs.readFile(projectPath)).syncbackRules or {}) :: Rules
local ignoreTrees = (rules.ignoreTrees or {}) :: { string }
local ignoreProperties = (rules.ignoreProperties or {}) :: { [string]: { string } }

local ignoredTrees: { [string]: boolean } = {}
for _, tree in ignoreTrees do
	local name = string.gsub(tree, "/", ".")
	ignoredTrees[name] = true
end

-- Each differs between two files of the same place. Lighting's time is compared by itself: Studio
-- writes it as TimeOfDay and world/ keeps it as ClockTime.
local OWN_PROPERTIES = { "ClockTime", "HistoryId", "Parent", "SourceAssetId", "TimeOfDay", "UniqueId" }

local database = roblox.getReflectionDatabase()
local propertiesByClass: { [string]: { string } } = {}

local function propertiesOf(instance: Instance): { string }
	local known = propertiesByClass[instance.ClassName]
	if known ~= nil then
		return known
	end
	local names: { string } = {}
	local at: string? = instance.ClassName
	while at ~= nil do
		local class = database:GetClass(at)
		if class == nil then
			break
		end
		local ignored: { string } = ignoreProperties[at] or {}
		for name, property in class.Properties do
			local tags = (property.Tags :: any) :: { string }
			local skip = table.find(OWN_PROPERTIES, name)
				or table.find(ignored, name)
				or table.find(tags, "Deprecated")
				or table.find(tags, "ReadOnly")
			if skip == nil and pcall(function()
				return (instance :: any)[name]
			end) then
				table.insert(names, name)
			end
		end
		at = class.Superclass
	end
	propertiesByClass[instance.ClassName] = names
	return names
end

local function valuesOf(instance: Instance, names: { string }): { any }
	local values = table.create(#names) :: { any }
	local read = pcall(function()
		for index, name in names do
			values[index] = (instance :: any)[name]
		end
	end)
	if not read then
		for index, name in names do
			local ok, value = pcall(function()
				return (instance :: any)[name]
			end)
			values[index] = if ok then value else nil
		end
	end
	return values
end

local function textOf(value: any): string
	return if typeof(value) == "Instance" then (value :: any):GetFullName() else tostring(value)
end

-- Two texts that are the same but for the rounding of their numbers.
local function rounded(left: string, right: string): boolean
	local NUMBER = "%-?%d+%.?%d*e?[%-%+]?%d*"
	if string.gsub(left, NUMBER, "#") ~= string.gsub(right, NUMBER, "#") then
		return false
	end
	local others = string.gmatch(right, NUMBER)
	for text in string.gmatch(left, NUMBER) do
		local one, other = tonumber(text), tonumber(others() or "")
		if one == nil or other == nil or math.abs(one - other) > 1e-4 * math.max(1, math.abs(one)) then
			return false
		end
	end
	return true
end

local function same(left: any, right: any): boolean
	if left == right then
		return true
	end
	local one, other = textOf(left), textOf(right)
	if one == other then
		return true
	elseif type(left) == "string" and type(right) == "string" then
		-- Rojo writes a script's lines with \n.
		return string.gsub(one, "\r\n", "\n") == string.gsub(other, "\r\n", "\n")
	end
	return rounded(one, other)
end

local function shown(value: any): string
	if value == nil then
		return "missing"
	end
	local text = textOf(value)
	if string.find(text, "[^%g ]") ~= nil or not utf8.len(text) then
		return "other data"
	elseif text == "" then
		return "empty"
	end
	return if #text > SHOWN then `{string.sub(text, 1, SHOWN)}…` else text
end

local function changed(name: string, left: any, right: any)
	print(`changed\t{name}\t{shown(left)}\t{shown(right)}`)
end

local function hoursOf(lighting: Instance): number?
	local ok, clock = pcall(function()
		return (lighting :: any).ClockTime
	end)
	if ok and type(clock) == "number" then
		return clock
	end
	local h, m, s = string.match((lighting :: any).TimeOfDay, "^(%-?%d+):(%d+):(%d+)$")
	return if h ~= nil then tonumber(h) :: number + tonumber(m) :: number / 60 + tonumber(s) :: number / 3600 else nil
end

local function compareValues(left: Instance, right: Instance)
	local path = left:GetFullName()
	local names = propertiesOf(left)
	local ours, theirs = valuesOf(left, names), valuesOf(right, names)
	for index, name in names do
		if not same(ours[index], theirs[index]) then
			changed(`{path}.{name}`, ours[index], theirs[index])
		end
	end
	if left.ClassName == "Lighting" then
		local one, other = hoursOf(left), hoursOf(right)
		if one ~= nil and other ~= nil and math.abs(one - other) > 1 / 1800 then
			changed(`{path}.ClockTime`, one, other)
		end
	end
	local attributes = right:GetAttributes()
	for name, value in left:GetAttributes() do
		-- Studio's own notes on a service, which Rojo leaves out.
		if string.sub(name, 1, 4) ~= "RBX_" and not same(value, attributes[name]) then
			changed(`{path}'s attribute {name}`, value, attributes[name])
		end
	end
	local tags, others = left:GetTags(), right:GetTags()
	table.sort(tags)
	table.sort(others)
	if table.concat(tags, ", ") ~= table.concat(others, ", ") then
		changed(`{path}'s tags`, table.concat(tags, ", "), table.concat(others, ", "))
	end
end

local pairsFound: { { Instance } } = {}

local function keyOf(instance: Instance): string
	return `{instance.ClassName}\0{instance.Name}`
end

local function compareTree(left: Instance, right: Instance, node: Node)
	table.insert(pairsFound, { left, right })
	local owners = (if type(node) == "table" then node else { ["$rest"] = node }) :: { [string]: Node }
	local rest: Node? = owners["$rest"]
	local waiting: { [string]: { Instance } } = {}
	for _, child in right:GetChildren() do
		local key = keyOf(child)
		waiting[key] = waiting[key] or {}
		table.insert(waiting[key], child)
	end
	local taken: { [string]: number } = {}
	for _, child in left:GetChildren() do
		local key = keyOf(child)
		local owner = (owners[child.Name] or rest) :: any
		local index = (taken[key] or 0) + 1
		taken[key] = index
		local twin = if waiting[key] ~= nil then waiting[key][index] else nil
		if owner == nil or owner == "code" or ignoredTrees[child:GetFullName()] then
			continue
		elseif twin ~= nil then
			compareTree(child, twin, owner)
		elseif owner == "world" then
			print(`lost\t{child:GetFullName()}\t{child.ClassName}\t{#child:GetDescendants()}`)
		end
	end
	for key, children in waiting do
		for index = (taken[key] or 0) + 1, #children do
			local child = children[index]
			if ((owners[child.Name] or rest) :: any) == "world" and not ignoredTrees[child:GetFullName()] then
				print(`extra\t{child:GetFullName()}\t{child.ClassName}`)
			end
		end
	end
end

for name, node in map do
	local left, right = saved:FindFirstChild(name), built:FindFirstChild(name)
	if left ~= nil and right ~= nil and node ~= "code" then
		compareTree(left, right, node :: any)
	end
end

local started = os.clock()
for index, pair in pairsFound do
	if index % 100 == 0 and os.clock() - started > SECONDS then
		print(`unchecked\t{index - 1}\t{#pairsFound}`)
		break
	end
	compareValues(pair[1], pair[2])
end

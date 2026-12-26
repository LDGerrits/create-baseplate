--!strict
-- Gives a place the instances that world/'s project files name and it lacks, from a place built from
-- world/. They come empty: what world/ holds in them isn't the place's, which later could seem to delete it. Syncback refuses a place without them, and one that somebody only built a map
-- in has no ReplicatedStorage.Assets. The place file is written again only when something was missing.
--
-- Usage: lune run .baseplate/tooling/scripts/world-complete <place.rbxl> <built.rbxl> <nodes.json>
-- where nodes.json lists each instance as its names from the service down, parents first.

local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")

local placePath, builtPath, nodesPath = process.args[1], process.args[2], process.args[3]
if placePath == nil or builtPath == nil or nodesPath == nil then
	print("usage: lune run .baseplate/tooling/scripts/world-complete <place.rbxl> <built.rbxl> <nodes.json>")
	process.exit(2)
end

local place = roblox.deserializePlace(fs.readFile(placePath))
local built = roblox.deserializePlace(fs.readFile(builtPath))
local nodes = serde.decode("json", fs.readFile(nodesPath)) :: { { string } }

local function find(root: any, names: { string }, count: number): any
	local at = root
	for index = 1, count do
		at = if at ~= nil then at:FindFirstChild(names[index]) else nil
	end
	return at
end

local added = false
for _, names in nodes do
	local own = find(built, names, #names)
	local parent = find(place, names, #names - 1)
	if own ~= nil and parent ~= nil and parent:FindFirstChild(names[#names]) == nil then
		local empty = own:Clone()
		empty:ClearAllChildren()
		empty.Parent = parent
		added = true
	end
end
if added then
	fs.writeFile(placePath, roblox.serializePlace(place, string.sub(placePath, -6) == ".rbxlx"))
end

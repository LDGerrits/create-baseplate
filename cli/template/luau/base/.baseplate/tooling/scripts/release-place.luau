--!strict
-- Turns the built place into the one that ships: without the test frameworks (DevPackages), the
-- specs, stories and storybooks that sit in src/ next to the code they test, and the attributes
-- Rojo leaves on instances to track them (Rojo_Id, Rojo_Target_*). Everything a player's client
-- downloads is in the place, so what only tests and tools use stays out of it.
--
-- Usage: lune run .baseplate/tooling/scripts/release-place <built place.rbxl> <release place.rbxl>

local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")

local input, output = process.args[1], process.args[2]
if input == nil or output == nil then
	print("usage: lune run .baseplate/tooling/scripts/release-place <built place.rbxl> <release place.rbxl>")
	process.exit(2)
end

local game = roblox.deserializePlace(fs.readFile(input))

local doomed: { roblox.Instance } = {}
for _, descendant in game:GetDescendants() do
	local name = descendant.Name
	local test = descendant:IsA("ModuleScript")
		and (
			string.match(name, "%.spec$") ~= nil
			or string.match(name, "%.story$") ~= nil
			or string.match(name, "%.storybook$") ~= nil
		)
	local devPackages = name == "DevPackages" and descendant.Parent == game:FindFirstChild("ReplicatedStorage")
	if test or devPackages then
		table.insert(doomed, descendant)
	end
end
-- A destroyed instance's descendants are destroyed with it, so the ones in the list no longer exist.
local removed = 0
for _, instance in doomed do
	if pcall(function()
		instance:Destroy()
	end) then
		removed += 1
	end
end

local stripped = 0
for _, descendant in game:GetDescendants() do
	for attribute in descendant:GetAttributes() do
		if string.sub(attribute, 1, 5) == "Rojo_" then
			descendant:SetAttribute(attribute, nil)
			stripped += 1
		end
	end
end

fs.writeFile(output, roblox.serializePlace(game))
print(`Wrote {output} without {removed} test and dev instances and {stripped} Rojo attributes.`)

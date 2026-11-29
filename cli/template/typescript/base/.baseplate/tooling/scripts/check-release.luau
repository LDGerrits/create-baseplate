--!strict
-- Opens the release place (see release-place.luau) and fails when it still holds what must not
-- ship to players: the test frameworks in DevPackages, specs, stories and storybooks, and Rojo's
-- link attributes.
--
-- Usage: lune run .baseplate/tooling/scripts/check-release <release place.rbxl>

local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")

local placePath = process.args[1]
if placePath == nil then
	print("usage: lune run .baseplate/tooling/scripts/check-release <release place.rbxl>")
	process.exit(2)
end

local game = roblox.deserializePlace(fs.readFile(placePath))

local problems: { string } = {}
for _, descendant in game:GetDescendants() do
	local name = descendant.Name
	if name == "DevPackages" then
		table.insert(problems, `{descendant:GetFullName()} ships the test frameworks to every player.`)
	end
	if
		descendant:IsA("ModuleScript")
		and (
			string.match(name, "%.spec$") ~= nil
			or string.match(name, "%.story$") ~= nil
			or string.match(name, "%.storybook$") ~= nil
		)
	then
		table.insert(problems, `{descendant:GetFullName()} is a test or story, which players don't need.`)
	end
	for attribute in descendant:GetAttributes() do
		if string.sub(attribute, 1, 5) == "Rojo_" then
			table.insert(problems, `{descendant:GetFullName()} still has Rojo's attribute {attribute}.`)
		end
	end
end

if #problems > 0 then
	for _, problem in problems do
		print(`✗ {problem}`)
	end
	print(
		`✗ {#problems} problems in the release place {placePath}; .baseplate/tooling/scripts/release-place.luau makes it from the build.`
	)
	process.exit(1)
end

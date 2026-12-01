--!strict
-- Turns the built place into the one that ships: without the test frameworks (DevPackages), the
-- specs, stories and storybooks that sit in src/ next to the code they test, and the attributes
-- Rojo leaves on instances to track them (Rojo_Id, Rojo_Target_*). Everything a player's client
-- downloads is in the place, so what only tests and tools use stays out of it.
--
-- It fails on what it can't take out (DevPackages mounted anywhere but ReplicatedStorage) and on
-- unions, which Open Cloud's place publishing doesn't update, and warns of the other instances it
-- doesn't.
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

-- Open Cloud's place publishing doesn't update PartOperation (unions), WrapLayer, WrapTarget and
-- WrapDeformer (BaseWraps), SurfaceAppearance, EditableImage and EditableMesh
-- (create.roblox.com/docs/cloud/guides/usage-place-publishing). A union fails: export it and import
-- it as a MeshPart, which Open Cloud publishes. The others warn, since modern PBR art and layered
-- clothing use them and it's unverified that publishing breaks them.
local WARNED = { "BaseWrap", "SurfaceAppearance", "EditableImage", "EditableMesh" }

local problems: { string } = {}
local doomed: { roblox.Instance } = {}
for _, descendant in game:GetDescendants() do
	local name = descendant.Name
	local test = descendant:IsA("ModuleScript")
		and (
			string.match(name, "%.spec$") ~= nil
			or string.match(name, "%.story$") ~= nil
			or string.match(name, "%.storybook$") ~= nil
		)
	if name == "DevPackages" and descendant.Parent ~= game:FindFirstChild("ReplicatedStorage") then
		table.insert(
			problems,
			`{descendant:GetFullName()} ships the test frameworks to every player: mount DevPackages in ReplicatedStorage, which the release leaves out.`
		)
	elseif test or name == "DevPackages" then
		table.insert(doomed, descendant)
	end
	if descendant:IsA("PartOperation") then
		table.insert(
			problems,
			`{descendant:GetFullName()} is a {descendant.ClassName}, which Open Cloud's place publishing doesn't update. Export it (Studio: right-click > Export Selection) and import it as a MeshPart with the 3D Importer, which Open Cloud publishes.`
		)
	end
	for _, class in WARNED do
		if descendant:IsA(class) then
			print(
				`! {descendant:GetFullName()} is a {descendant.ClassName}, which Open Cloud's place publishing is documented not to update (create.roblox.com/docs/cloud/guides/usage-place-publishing). After a publish that changed it, check it in the published place; if it didn't update, publish that version from Studio (mise run build, open build/game.rbxl, File > Publish to Roblox).`
			)
			break
		end
	end
end

if #problems > 0 then
	for _, problem in problems do
		print(`✗ {problem}`)
	end
	process.exit(1)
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

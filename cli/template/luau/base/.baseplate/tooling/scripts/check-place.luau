--!strict

local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")

type Instance = roblox.Instance

local placePath = process.args[1]
if placePath == nil then
	print("usage: lune run .baseplate/tooling/scripts/check-place <place.rbxl>")
	process.exit(2)
end

local game = roblox.deserializePlace(fs.readFile(placePath))

local CLIENT_VISIBLE =
	{ "ReplicatedStorage", "ReplicatedFirst", "StarterPlayer", "StarterGui", "StarterPack", "Workspace" }
local SERVER_ONLY = { "ServerScriptService", "ServerStorage" }
local PACKAGES = { Packages = true, DevPackages = true, ServerPackages = true }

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

local problems = {}
for _, serviceName in CLIENT_VISIBLE do
	local service = game:FindFirstChild(serviceName)
	if service == nil then
		continue
	end
	for _, descendant in service:GetDescendants() do
		if not descendant:IsA("LuaSourceContainer") or inPackages(descendant) then
			continue
		end
		-- Lune has no Enum global; a Script's RunContext is an EnumItem, which has a Name.
		local isServerScript = descendant.ClassName == "Script" and (descendant :: any).RunContext.Name ~= "Client"
		if isServerScript then
			continue
		end
		local source = (descendant :: any).Source :: string
		for _, serverOnly in SERVER_ONLY do
			local reached = string.find(source, `[GF][ei][tn]d?Service%s*%(?%s*["']{serverOnly}["']`)
				or string.find(source, `game%s*%.%s*{serverOnly}%f[^%w_]`)
				or string.find(source, `game%s*%[%s*["']{serverOnly}["']%s*%]`)
			if reached then
				table.insert(
					problems,
					`{descendant:GetFullName()} reaches {serverOnly}, which is empty on clients. Move the code it needs into a shared/ folder, or this file into a server/ one.`
				)
			end
		end
	end
end

if #problems > 0 then
	for _, problem in problems do
		print(`✗ {problem}`)
	end
	process.exit(1)
end

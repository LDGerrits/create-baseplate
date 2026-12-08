local ReplicatedStorage = game:GetService("ReplicatedStorage")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local describe, expect, it = JestGlobals.describe, JestGlobals.expect, JestGlobals.it

local PlayerData = require(script.Parent.PlayerData)

local FIRST_SAVE = { coins = 5 }

describe("PlayerData", function()
	it("loads what the first version saved, through COLLECTION's migrations", function()
		local data = table.clone(FIRST_SAVE) :: any -- each migration changes its shape
		for _, migration in PlayerData.COLLECTION.migrations do
			data = if type(migration) == "function" then migration(data) else migration.migrate(data)
		end
		expect(PlayerData.COLLECTION.validate(data)).toBe(true)
	end)
end)

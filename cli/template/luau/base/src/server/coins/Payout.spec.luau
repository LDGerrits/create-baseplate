local ReplicatedStorage = game:GetService("ReplicatedStorage")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local describe, expect, it = JestGlobals.describe, JestGlobals.expect, JestGlobals.it

local PlayerData = require(ReplicatedStorage.Shared.playerdata.PlayerData)
local payout = require(script.Parent.Payout)

describe("payout", function()
	it("gives one coin without changing the data it was given", function()
		local data = table.clone(PlayerData.DEFAULT)

		expect(payout(data).coins).toBe(1)
		expect(data.coins).toBe(0)
	end)
end)

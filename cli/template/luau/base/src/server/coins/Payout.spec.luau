local ReplicatedStorage = game:GetService("ReplicatedStorage")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local describe, expect, it = JestGlobals.describe, JestGlobals.expect, JestGlobals.it

local payout = require(script.Parent.Payout)

describe("payout", function()
	it("gives one coin without changing the data it was given", function()
		local data = { coins = 2 }

		expect(payout(data)).toEqual({ coins = 3 })
		expect(data.coins).toBe(2)
	end)
end)

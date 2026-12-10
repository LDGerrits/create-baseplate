local ReplicatedStorage = game:GetService("ReplicatedStorage")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local describe, expect, it = JestGlobals.describe, JestGlobals.expect, JestGlobals.it

local PlayerDataSlice = require(script.Parent.PlayerDataSlice)
local Reflex = require(ReplicatedStorage.Packages.Reflex)

describe("PlayerDataSlice", function()
	it("adds coins to a loaded player only, keeping the rest of their data", function()
		local slice = PlayerDataSlice.slice:clone() :: any -- Reflex types a string-keyed state's actions as its entries
		slice.loadPlayerData("a", { coins = 0, gems = 2 })
		slice.addCoins("a", 3)
		slice.addCoins("b", 3)
		expect(slice:getState()).toEqual({ a = { coins = 3, gems = 2 } })
	end)

	it("sends a player only the changes to their own data", function()
		local own: Reflex.BroadcastAction = { name = "addCoins", arguments = { "a", 3 } :: { unknown } }
		local other: Reflex.BroadcastAction = { name = "setSecondsLeft", arguments = { "b" } }
		local theirs: Reflex.BroadcastAction = { name = "addCoins", arguments = { "b", 3 } :: { unknown } }
		expect(PlayerDataSlice.ownPlayerDataAction("a", own)).toEqual(own)
		expect(PlayerDataSlice.ownPlayerDataAction("a", theirs)).toBe(nil)
		expect(PlayerDataSlice.ownPlayerDataAction("a", other)).toEqual(other)
	end)

	it("hydrates a player with only their own data", function()
		expect(PlayerDataSlice.ownPlayerData("a", { a = { coins = 1 }, b = { coins = 2 } })).toEqual({
			a = { coins = 1 },
		})
		expect(PlayerDataSlice.ownPlayerData("c", { a = { coins = 1 } })).toEqual({})
	end)
end)

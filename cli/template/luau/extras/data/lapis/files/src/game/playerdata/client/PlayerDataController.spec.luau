local ReplicatedStorage = game:GetService("ReplicatedStorage")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local beforeEach = JestGlobals.beforeEach
local describe = JestGlobals.describe
local expect = JestGlobals.expect
local it = JestGlobals.it
local jest = JestGlobals.jest

local PlayerData = require(ReplicatedStorage.Shared.game.playerdata.PlayerData)

describe("PlayerDataController", function()
	local PlayerDataController
	beforeEach(function()
		jest.resetModules()
		PlayerDataController = require(script.Parent.PlayerDataController)
	end)

	it("has no data before the server sends a copy", function()
		expect(PlayerDataController.get()).toBeNil()
	end)

	it("keeps the latest copy and announces each", function()
		local heard: { PlayerData.PlayerData } = {}
		PlayerDataController.changed:Connect(function(data)
			table.insert(heard, data)
		end)
		local first = { coins = 1, purchaseIds = {} }
		local second = { coins = 2, purchaseIds = {} }
		PlayerDataController.receive(first)
		PlayerDataController.receive(second)
		expect(PlayerDataController.get()).toBe(second)
		expect(heard).toEqual({ first, second })
	end)

	it("runs a whenLoaded callback once the first copy arrives, and at once after", function()
		local before: { PlayerData.PlayerData } = {}
		PlayerDataController.whenLoaded(function(data)
			table.insert(before, data)
		end)
		expect(before).toEqual({})
		local data = { coins = 3, purchaseIds = {} }
		PlayerDataController.receive(data)
		PlayerDataController.receive({ coins = 4, purchaseIds = {} })
		expect(before).toEqual({ data })

		local after: PlayerData.PlayerData? = nil
		PlayerDataController.whenLoaded(function(latest)
			after = latest
		end)
		expect(after).toEqual({ coins = 4, purchaseIds = {} })
	end)
end)

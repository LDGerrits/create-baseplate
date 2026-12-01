local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local ServerScriptService = game:GetService("ServerScriptService")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local beforeAll = JestGlobals.beforeAll
local beforeEach = JestGlobals.beforeEach
local describe = JestGlobals.describe
local expect = JestGlobals.expect
local it = JestGlobals.it

local PlayerData = require(ReplicatedStorage.Shared.game.playerdata.PlayerData)
local PlayerDataService = require(ServerScriptService.game.playerdata.PlayerDataService)
local PurchaseService = require(script.Parent.PurchaseService)

local GRANTED = Enum.ProductPurchaseDecision.PurchaseGranted
local NOT_YET = Enum.ProductPurchaseDecision.NotProcessedYet

local function addCoins(amount: number)
	return function(data: PlayerData.PlayerData): PlayerData.PlayerData
		local changed = table.clone(data)
		changed.coins += amount
		return changed
	end
end

-- Lapis moves only while physics runs, which an Open Cloud execution session doesn't do: there the
-- tests that load data skip, as in the data service's spec.
local function whileSimulating(name: string, tests: () -> ())
	if RunService:IsRunning() then
		describe(name, tests)
	else
		describe.skip(name, tests)
	end
end

-- Loaded once, as the data service's spec explains: each test registers its own products.
describe("PurchaseService", function()
	beforeAll(function()
		PurchaseService.register(1001, addCoins(100))
		PurchaseService.register(1002, function()
			error("the grant broke")
		end)
	end)

	local collections = 0
	beforeEach(function()
		collections += 1
		PlayerDataService.useMockCollection(`Purchases_{collections}`)
	end)

	whileSimulating("with data loaded", function()
		it("grants a purchase and saves it", function()
			PlayerDataService.load(1)
			local decision = PurchaseService.processReceipt({ PlayerId = 1, ProductId = 1001, PurchaseId = "a" })
			expect(decision).toBe(GRANTED)
			expect(PlayerDataService.get(1)).toEqual({ coins = 100, purchaseIds = { "a" } })
			PlayerDataService.release(1)
			PlayerDataService.load(1)
			expect(PlayerDataService.get(1)).toEqual({ coins = 100, purchaseIds = { "a" } })
		end)

		it("grants a receipt offered again only once, and answers that it's granted", function()
			PlayerDataService.load(1)
			local receipt = { PlayerId = 1, ProductId = 1001, PurchaseId = "b" }
			expect(PurchaseService.processReceipt(receipt)).toBe(GRANTED)
			expect(PurchaseService.processReceipt(receipt)).toBe(GRANTED)
			expect(PlayerDataService.get(1)).toEqual({ coins = 100, purchaseIds = { "b" } })
		end)

		it("waits on a product with no grant, changing nothing", function()
			PlayerDataService.load(1)
			local decision = PurchaseService.processReceipt({ PlayerId = 1, ProductId = 9999, PurchaseId = "d" })
			expect(decision).toBe(NOT_YET)
			expect(PlayerDataService.get(1)).toEqual(PlayerData.DEFAULT)
		end)

		it("waits when the grant fails, changing nothing", function()
			PlayerDataService.load(1)
			local decision = PurchaseService.processReceipt({ PlayerId = 1, ProductId = 1002, PurchaseId = "e" })
			expect(decision).toBe(NOT_YET)
			expect(PlayerDataService.get(1)).toEqual(PlayerData.DEFAULT)
		end)

		it("keeps only the latest purchase IDs", function()
			PlayerDataService.load(1)
			for index = 1, 52 do
				PurchaseService.processReceipt({ PlayerId = 1, ProductId = 1001, PurchaseId = `f{index}` })
			end
			local purchaseIds = (PlayerDataService.get(1) :: PlayerData.PlayerData).purchaseIds
			expect(#purchaseIds).toBe(50)
			expect(purchaseIds[1]).toBe("f3")
			expect(purchaseIds[50]).toBe("f52")
		end)
	end)

	it("waits for a player whose data isn't loaded", function()
		local decision = PurchaseService.processReceipt({ PlayerId = 2, ProductId = 1001, PurchaseId = "c" })
		expect(decision).toBe(NOT_YET)
	end)

	it("refuses a second grant for a product", function()
		expect(function()
			PurchaseService.register(1001, addCoins(1))
		end).toThrow("already has a grant")
	end)
end)

local MarketplaceService = game:GetService("MarketplaceService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local describe = JestGlobals.describe
local expect = JestGlobals.expect
local it = JestGlobals.it

-- One of Roblox's own places.
local CROSSROADS = 1818

describe("MarketplaceService, which Roblox's servers answer", function()
	it("knows an asset by its ID", function()
		local info = MarketplaceService:GetProductInfoAsync(CROSSROADS, Enum.InfoType.Asset)

		expect(info.Name).toBe("Crossroads")
		expect(info.AssetTypeId).toBe(Enum.AssetType.Place.Value)
	end)
end)

import { describe, expect, it } from "@rbxts/jest-globals";
import { MarketplaceService } from "@rbxts/services";

// One of Roblox's own places.
const CROSSROADS = 1818;

describe("MarketplaceService, which Roblox's servers answer", () => {
	it("knows an asset by its ID", () => {
		const info = MarketplaceService.GetProductInfoAsync(CROSSROADS, Enum.InfoType.Asset) as AssetProductInfo;

		expect(info.Name).toBe("Crossroads");
		expect(info.AssetTypeId).toBe(AssetTypeId.Place);
	});
});

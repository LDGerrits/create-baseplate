local MarketplaceService = game:GetService("MarketplaceService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")

local PlayerData = require(ReplicatedStorage.Shared.game.playerdata.PlayerData)
local PlayerDataService = require(ServerScriptService.game.playerdata.PlayerDataService)

type PlayerData = PlayerData.PlayerData
-- What a grant does to the player's saved data: it returns a changed copy, as `PlayerDataService.update`'s function does.
export type Grant = (data: PlayerData) -> PlayerData
-- The fields of Roblox's receipt this uses.
export type Receipt = {
	PlayerId: number,
	ProductId: number,
	PurchaseId: string,
}

-- How many purchase IDs the data keeps. Roblox offers a receipt again only until it is granted, so
-- the latest are enough to know one granted already.
local KEPT_PURCHASE_IDS = 50

local PurchaseService = {}

local grants: { [number]: Grant } = {}

-- Grants `productId` with `grant` whenever a player buys it. Each product has one grant.
function PurchaseService.register(productId: number, grant: Grant)
	if grants[productId] then
		error(`Product {productId} already has a grant`, 2)
	end
	grants[productId] = grant
end

local function withPurchase(data: PlayerData, purchaseId: string): PlayerData
	local copy = table.clone(data)
	local purchaseIds = table.clone(data.purchaseIds)
	table.insert(purchaseIds, purchaseId)
	while #purchaseIds > KEPT_PURCHASE_IDS do
		table.remove(purchaseIds, 1)
	end
	copy.purchaseIds = purchaseIds
	return copy
end

-- Answers a receipt: PurchaseGranted once a save holding the purchase has finished, else
-- NotProcessedYet, and Roblox offers the receipt again later, here or on the player's next server.
function PurchaseService.processReceipt(receipt: Receipt): Enum.ProductPurchaseDecision
	local userId, purchaseId = receipt.PlayerId, receipt.PurchaseId
	-- The data service releases a player's data when they leave, so loaded data means they are here.
	local data = PlayerDataService.get(userId)
	if data == nil then
		return Enum.ProductPurchaseDecision.NotProcessedYet
	end
	local grant = grants[receipt.ProductId]
	if grant == nil then
		warn(`No grant is registered for product {receipt.ProductId}: its purchases wait until one is.`)
		return Enum.ProductPurchaseDecision.NotProcessedYet
	end
	if table.find(data.purchaseIds, purchaseId) == nil then
		local ok, problem = pcall(PlayerDataService.update, userId, function(current: PlayerData): PlayerData
			return withPurchase(grant(current), purchaseId)
		end)
		if not ok then
			warn(`Product {receipt.ProductId}'s grant failed for player {userId}: {problem}`)
			return Enum.ProductPurchaseDecision.NotProcessedYet
		end
	end
	while true do
		local saved = PlayerDataService.saveAsync(userId)
		if saved == nil then
			return Enum.ProductPurchaseDecision.NotProcessedYet
		elseif table.find(saved.purchaseIds, purchaseId) then
			return Enum.ProductPurchaseDecision.PurchaseGranted
		end
	end
end

function PurchaseService.start()
	MarketplaceService.ProcessReceipt = function(receiptInfo)
		return PurchaseService.processReceipt(receiptInfo :: any) -- Roblox types the receipt as a plain table
	end
end

return PurchaseService

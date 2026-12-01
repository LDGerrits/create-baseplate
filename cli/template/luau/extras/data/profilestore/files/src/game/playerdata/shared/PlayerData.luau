export type PlayerData = {
	coins: number,
	-- The IDs of the latest purchases granted, oldest first, so a receipt Roblox offers again isn't granted twice.
	purchaseIds: { string },
}

local DEFAULT: PlayerData = {
	coins = 0,
	purchaseIds = {},
}

return {
	DEFAULT = DEFAULT,
}

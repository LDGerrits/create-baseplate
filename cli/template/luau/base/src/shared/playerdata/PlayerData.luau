export type PlayerData = {
	coins: number,
}

local DEFAULT: PlayerData = table.freeze({ coins = 0 })

-- CharmSync tracks one state per key for the whole server, so each player's copy needs a key of its own.
local function syncKey(player: Player): string
	return `playerData:{player.UserId}`
end

return {
	DEFAULT = DEFAULT,
	syncKey = syncKey,
}

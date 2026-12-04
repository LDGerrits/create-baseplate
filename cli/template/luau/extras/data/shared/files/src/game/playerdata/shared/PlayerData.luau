export type PlayerData = {
	coins: number,
}

local DEFAULT: PlayerData = table.freeze({ coins = 0 })

return {
	DEFAULT = DEFAULT,
}

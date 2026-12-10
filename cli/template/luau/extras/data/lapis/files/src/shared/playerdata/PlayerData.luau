local ReplicatedStorage = game:GetService("ReplicatedStorage")

local t = require(ReplicatedStorage.Packages.t)

export type PlayerData = {
	coins: number,
}

local DEFAULT: PlayerData = table.freeze({ coins = 0 })

local COLLECTION = {
	defaultData = DEFAULT,
	validate = t.strictInterface({ coins = t.number }),
	migrations = {} :: { any },
	freezeData = true,
}

return {
	DEFAULT = DEFAULT,
	COLLECTION = COLLECTION,
}

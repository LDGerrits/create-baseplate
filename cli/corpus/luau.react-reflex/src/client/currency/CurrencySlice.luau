local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Reflex = require(ReplicatedStorage.Packages.Reflex)

export type CurrencyState = { coins: number? }

local CurrencySlice = {}

CurrencySlice.producer = Reflex.createProducer({ coins = nil } :: CurrencyState, {
	setCoins = function(state: CurrencyState, coins: number): CurrencyState
		local changed = table.clone(state)
		changed.coins = coins

		return changed
	end,
})

function CurrencySlice.selectCoins(state: { currency: CurrencyState }): number?
	return state.currency.coins
end

return CurrencySlice

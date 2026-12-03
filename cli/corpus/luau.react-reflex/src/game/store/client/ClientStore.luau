local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Reflex = require(ReplicatedStorage.Packages.Reflex)
local CurrencySlice = require(script.Parent.Parent.currency.CurrencySlice)

local ClientStore = {}

ClientStore.store = Reflex.combineProducers({ currency = CurrencySlice.producer })
export type RootState = typeof(ClientStore.store:getState())

return ClientStore

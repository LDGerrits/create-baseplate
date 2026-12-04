local ReplicatedStorage = game:GetService("ReplicatedStorage")

local PlayerData = require(script.Parent.PlayerData)
local Reflex = require(ReplicatedStorage.Packages.Reflex)

type PlayerData = PlayerData.PlayerData
export type State = { [string]: PlayerData? }

export type Actions = {
	loadPlayerData: (name: string, data: PlayerData) -> State,
	closePlayerData: (name: string) -> State,
	addCoins: (name: string, amount: number) -> State,
}

local function with(state: State, name: string, data: PlayerData?): State
	local copy = table.clone(state)
	copy[name] = data

	return copy
end

local slice = Reflex.createProducer({} :: State, {
	loadPlayerData = function(state: State, name: string, data: PlayerData): State
		return with(state, name, data)
	end,
	closePlayerData = function(state: State, name: string): State
		return with(state, name, nil)
	end,
	addCoins = function(state: State, name: string, amount: number): State
		local data = state[name]
		return if data then with(state, name, { coins = data.coins + amount }) else state
	end,
})

local function selectPlayerData(name: string)
	return function(state: { playerData: State }): PlayerData?
		return state.playerData[name]
	end
end

return {
	slice = slice,
	selectPlayerData = selectPlayerData,
}

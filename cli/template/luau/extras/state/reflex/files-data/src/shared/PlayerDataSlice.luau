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
		if not data then
			return state
		end

		local changed = table.clone(data)
		changed.coins += amount

		return with(state, name, changed)
	end,
})

local function selectPlayerData(name: string)
	return function(state: { playerData: State }): PlayerData?
		return state.playerData[name]
	end
end

local function ownPlayerDataAction(name: string, action: Reflex.BroadcastAction): Reflex.BroadcastAction?
	if slice:getDispatchers()[action.name] ~= nil and action.arguments[1] ~= name then
		return nil
	end

	return action
end

local function ownPlayerData(name: string, state: State): State
	return { [name] = state[name] }
end

return {
	ownPlayerDataAction = ownPlayerDataAction,
	ownPlayerData = ownPlayerData,
	slice = slice,
	selectPlayerData = selectPlayerData,
}

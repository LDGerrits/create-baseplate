local ReplicatedStorage = game:GetService("ReplicatedStorage")

local PlayerData = require(script.Parent.PlayerData)
local Remo = require(ReplicatedStorage.Packages.Remo)
local t = require(ReplicatedStorage.Packages.t)

type Remotes = {
	playerData: {
		changed: Remo.ServerToClient<PlayerData.PlayerData>,
	},
}

-- The server sends each player their own saved data, never another's; the client sends none.
local remotes: Remotes = Remo.createRemotes({
	playerData = Remo.namespace({
		changed = Remo.remote(t.table),
	}),
})

return remotes.playerData

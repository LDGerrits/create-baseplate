local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Remo = require(ReplicatedStorage.Packages.Remo)
local t = require(ReplicatedStorage.Packages.t)

type Remotes = {
	playerData: {
		sync: Remo.ServerToClient<{ any }>,
	},
}

local remotes: Remotes = Remo.createRemotes({
	playerData = Remo.namespace({
		sync = Remo.remote(t.table),
	}),
})

return remotes.playerData

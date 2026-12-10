local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Remo = require(ReplicatedStorage.Packages.Remo)
local t = require(ReplicatedStorage.Packages.t)

type Remotes = {
	store: {
		start: Remo.ClientToServer<>,
		dispatch: Remo.ServerToClient<{ any }>,
	},
}

local remotes: Remotes = Remo.createRemotes({
	store = Remo.namespace({
		-- trusts-client: starting a player's broadcast again does nothing.
		start = Remo.remote(),
		dispatch = Remo.remote(t.table),
	}),
})

return remotes.store

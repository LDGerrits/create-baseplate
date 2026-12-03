local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Remo = require(ReplicatedStorage.Packages.Remo)
local t = require(ReplicatedStorage.Packages.t)

type Remotes = {
	shop: {
		buy: Remo.ClientToServer<string>,
		coinsChanged: Remo.ServerToClient<number>,
	},
}

local remotes: Remotes = Remo.createRemotes({
	shop = Remo.namespace({
		buy = Remo.remote(t.string).middleware(Remo.throttleMiddleware(1)),
		coinsChanged = Remo.remote(t.number),
	}),
})

return remotes.shop

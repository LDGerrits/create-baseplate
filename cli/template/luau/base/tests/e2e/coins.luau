--!nolint DeprecatedApi
type Context = {
	ReadSource: (LuaSourceContainer) -> string,
	Join: (profile: { identity: { userId: number, name: string } }) -> Player,
}

-- r-engine doesn't run the game's scripts by itself: the test runs the ones it needs.
local function boot(Context: Context, source: LuaSourceContainer)
	local run = assert(loadstring(Context.ReadSource(source), "=" .. source:GetFullName()))
	setfenv(run, setmetatable({ script = source }, { __index = getfenv(0) }) :: any)
	task.spawn(run)
end

local function waitFor<T>(what: string, check: () -> T?, seconds: number?): T
	local limit = seconds or 5
	local deadline = os.clock() + limit
	while os.clock() < deadline do
		local value = check()
		if value then
			return value
		end
		task.wait()
	end
	error(`gave up after {limit} s waiting for {what}`)
end

return {
	Server = function(Context: Context)
		local ServerScriptService = game:GetService("ServerScriptService")
		boot(Context, ServerScriptService.playerdata.PlayerData)
		boot(Context, ServerScriptService.coins.Coins)
		local PlayerDataState = (require :: any)(ServerScriptService.playerdata.PlayerDataState)
		local function coins(name: string): number?
			local data = PlayerDataState.get(name)
			return data and data.coins
		end

		Context.Join({ identity = { userId = 2, name = "Bob" } })
		waitFor("Bob's data", function()
			return coins("Bob")
		end)
		assert(coins("Bob") == 0, `expected a new player to start with 0 coins, got {coins("Bob")}`)

		-- The player whose client runs this test is the one that isn't Bob. Bob's coins differ from theirs, so
		-- a client shown Bob's copy shows too many.
		PlayerDataState.set("Bob", { coins = 100 })

		-- The test runs on simulated time: a minute passes at once.
		waitFor("the minute's coin", function()
			return coins("Bob") == 101
		end, 90)
		game:GetService("ReplicatedStorage"):SetAttribute("Checked", true)
	end,

	Client = function()
		local ReplicatedStorage = game:GetService("ReplicatedStorage")
		local StarterPlayerScripts = game:GetService("StarterPlayer").StarterPlayerScripts
		local PlayerDataController = (require :: any)(StarterPlayerScripts.playerdata.PlayerDataController)
		PlayerDataController.start()
		local PlayerDataState = (require :: any)(StarterPlayerScripts.playerdata.PlayerDataState)

		waitFor("its own coin", function()
			local data = PlayerDataState.get()
			return data and data.coins == 1
		end, 120)
		waitFor("the server's checks", function()
			return ReplicatedStorage:GetAttribute("Checked")
		end, 120)
		local data = PlayerDataState.get()
		assert(data and data.coins == 1, `expected the player's own 1 coin, got {data and data.coins} (Bob's has 101)`)
		print("@done")
	end,
}

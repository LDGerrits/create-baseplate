# Server state and rejoining

A test of the server's state, and of what survives a rejoin. Start from this one, `tests/e2e/<feature>.luau`, which gives a second player 50 coins, has them leave and join again, and checks the coins are still there:

```luau
--!nolint DeprecatedApi
type Context = {
	ReadSource: (LuaSourceContainer) -> string,
	Join: (profile: { identity: { userId: number, name: string } }) -> Player,
	Leave: (player: Player) -> (),
}

local function bootServer(Context: Context)
	local runtime = game:GetService("ServerScriptService").runtime
	local run = assert(loadstring(Context.ReadSource(runtime), "=" .. runtime:GetFullName()))
	setfenv(run, setmetatable({ script = runtime }, { __index = getfenv(0) }) :: any)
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
		bootServer(Context)
		-- The same module the game uses, so this is the server's live state.
		local store = (require :: any)(game:GetService("ServerScriptService").store).store
		local function coins(): number?
			local data = store:getState().playerData.Bob
			return data and data.coins
		end

		-- A second player, which the test can make leave and join again.
		local bob = { identity = { userId = 2, name = "Bob" } }
		local first = Context.Join(bob)
		waitFor("Bob's data", coins)
		store.addCoins("Bob", 50)

		Context.Leave(first)
		waitFor("the server to let go of Bob", function()
			return coins() == nil
		end)
		Context.Join(bob)
		local saved = waitFor("Bob's saved data", coins)
		assert(saved == 50, `expected 50 coins after rejoining, got {saved}`)
		game:GetService("ReplicatedStorage"):SetAttribute("Checked", true)
	end,

	Client = function()
		local ReplicatedStorage = game:GetService("ReplicatedStorage")
		waitFor("the server's checks", function()
			return ReplicatedStorage:GetAttribute("Checked")
		end, 30)
		print("@done")
	end,
}
```

- `Server` reads and changes state by requiring the game's own compiled modules: here the Reflex store, whose slices and actions are in `src/shared/`. Replace it with how this game holds what you're testing.
- A player added with `Context.Join` gets a character, as the first one has.
- `Server` tells `Client` it is done through an attribute, since the test passes only when the client prints `@done`.

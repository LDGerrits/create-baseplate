--!nolint DeprecatedApi
local function bootServer(Context: { ReadSource: (LuaSourceContainer) -> string })
	local main = game:GetService("ServerScriptService").app.Main
	local run = assert(loadstring(Context.ReadSource(main), "=" .. main:GetFullName()))
	setfenv(run, setmetatable({ script = main }, { __index = getfenv(0) }) :: any)
	task.spawn(run)
end

local function waitFor<T>(what: string, check: () -> T?, seconds: number?): T
	local deadline = os.clock() + (seconds or 5)
	while os.clock() < deadline do
		local value = check()
		if value then
			return value
		end
		task.wait()
	end
	error(`timed out waiting for {what}`)
end

return {
	Server = function(Context)
		bootServer(Context)
	end,

	Client = function()
		-- The server sends the player's data once it has loaded; the controller starts well after, and
		-- still gets that first copy, which Roblox held for it.
		task.wait(10)
		local PlayerDataController =
			require(game:GetService("StarterPlayer").StarterPlayerScripts.game.playerdata.PlayerDataController) :: any
		PlayerDataController.start()
		local data = waitFor("the player's data", PlayerDataController.get)
		assert(data.coins == 0, `expected 0 coins, got {data.coins}`)
		print("@done")
	end,
}

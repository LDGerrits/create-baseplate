--!nolint DeprecatedApi
-- ree doesn't run the game's scripts by itself: the test runs the ones it needs.
local function boot(Context: { ReadSource: (LuaSourceContainer) -> string }, source: LuaSourceContainer)
	local run = assert(loadstring(Context.ReadSource(source), "=" .. source:GetFullName()))
	setfenv(run, setmetatable({ script = source }, { __index = getfenv(0) }) :: any)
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

-- The server creates the remotes as its services load; Remo names each after its namespace.
local function remote(name: string): RemoteEvent
	return waitFor(`the dailyReward.{name} remote`, function(): RemoteEvent?
		for _, descendant in game:GetService("ReplicatedStorage"):GetDescendants() do
			if descendant.Name == `dailyReward.{name}` and descendant:IsA("RemoteEvent") then
				return descendant
			end
		end
		return nil
	end)
end

return {
	Server = function(Context)
		local ServerScriptService = game:GetService("ServerScriptService")
		boot(Context, ServerScriptService.game.currency.Currency)
		boot(Context, ServerScriptService.features.dailyreward.DailyReward)
	end,

	Client = function()
		local values = {}
		remote("changed").OnClientEvent:Connect(function(value)
			table.insert(values, value)
		end)
		remote("request"):FireServer()
		waitFor("the server's answer", function()
			return #values >= 1
		end)
		assert(values[1] == 0, `expected 0, got {values[1]}`)
		print("@done")
	end,
}

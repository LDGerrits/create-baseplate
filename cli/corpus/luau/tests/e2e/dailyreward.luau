--!nolint DeprecatedApi
local function boot(Context: { ReadSource: (LuaSourceContainer) -> string }, source: LuaSourceContainer)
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
		boot(Context, ServerScriptService.currency.Currency)
		boot(Context, ServerScriptService.dailyreward.DailyReward)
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

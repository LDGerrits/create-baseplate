--!nolint DeprecatedApi
-- ree never fires `Touched`; the engine spec beside the service covers the touch.

local function bootServer(Context: { ReadSource: (LuaSourceContainer) -> string })
	local runtime = game:GetService("ServerScriptService").app.runtime
	local run = assert(loadstring(Context.ReadSource(runtime), "=" .. runtime:GetFullName()))
	setfenv(run, setmetatable({ script = runtime }, { __index = getfenv(0) }) :: any)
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
		local coins = game:GetService("CollectionService"):GetTagged("Coin")
		assert(#coins == 1, `expected one coin in the map, got {#coins}`)
	end,

	Client = function()
		local player = game:GetService("Players").LocalPlayer
		local counter = waitFor("the coin counter", function(): IntValue?
			local leaderstats = player:FindFirstChild("leaderstats")
			local coins = leaderstats and leaderstats:FindFirstChild("Coins")
			return if coins and coins:IsA("IntValue") then coins else nil
		end)
		assert(counter.Value == 0, `expected 0, got {counter.Value}`)
		print("@done")
	end,
}

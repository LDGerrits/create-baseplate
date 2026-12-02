--!nolint DeprecatedApi
local function bootServer(Context: { ReadSource: (LuaSourceContainer) -> string })
	local main = game:GetService("ServerScriptService").app.main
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

-- Flamework creates each network's remotes as the server starts, in a folder named after its file.
local function remote(network: string, name: string): RemoteEvent
	return waitFor(`the {network} {name} remote`, function(): RemoteEvent?
		for _, folder in game:GetService("ReplicatedStorage"):GetChildren() do
			if folder:IsA("Folder") and string.find(folder.Name, network, 1, true) then
				local found = folder:FindFirstChild(name)
				if found and found:IsA("RemoteEvent") then
					return found
				end
			end
		end
		return nil
	end)
end

return {
	Server = function(Context)
		bootServer(Context)
	end,

	-- A claim goes to the server, which gives the bonus once: the player's copy of their data shows
	-- the coins, and a second claim the same day changes nothing.
	Client = function()
		local copies = {}
		remote("/player-data-network@PlayerDataNetwork", "changed").OnClientEvent:Connect(function(data)
			table.insert(copies, data)
		end)
		waitFor("the player's data", function()
			return #copies >= 1
		end)
		local claim = remote("/daily-bonus-network@DailyBonusNetwork", "claim")
		claim:FireServer()
		local given = waitFor("the bonus", function()
			local latest = copies[#copies]
			return if latest.coins > 0 then latest else nil
		end)
		assert(given.coins == 50, `expected 50 coins, got {given.coins}`)
		assert(given.lastDailyBonus > 0, "expected the claim's time to be saved")
		task.wait(1.1)
		claim:FireServer()
		task.wait(0.5)
		assert(copies[#copies].coins == 50, `a second claim gave more: {copies[#copies].coins}`)
		print("@done")
	end,
}

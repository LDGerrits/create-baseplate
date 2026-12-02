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

-- Flamework creates the remotes as the server starts, in a folder named after the network file.
local NETWORK = "/player-data-network@PlayerDataNetwork"

local function remote(name: string): RemoteEvent
	return waitFor(`the player-data {name} remote`, function(): RemoteEvent?
		for _, folder in game:GetService("ReplicatedStorage"):GetChildren() do
			if folder:IsA("Folder") and string.find(folder.Name, NETWORK, 1, true) then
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

	Client = function()
		local changed = remote("changed")
		-- Listen only well after the server has sent the first copy, as a controller that starts late
		-- does: Roblox keeps a remote's events until a listener connects.
		task.wait(5)
		local copies = {}
		changed.OnClientEvent:Connect(function(data)
			table.insert(copies, data)
		end)
		waitFor("the first copy of the player's data", function()
			return #copies >= 1
		end)
		assert(copies[1].coins == 0, `expected 0 coins, got {copies[1].coins}`)
		print("@done")
	end,
}

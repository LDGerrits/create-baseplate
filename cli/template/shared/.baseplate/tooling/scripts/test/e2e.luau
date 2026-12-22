--!strict
-- What `mise run test` runs for each end-to-end test, which it mounts in ReplicatedStorage. The test's
-- `Server` and `Client` get r-engine's Context, with two functions of its own; the run ends once both return.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local SERVER_DONE = "EndToEndServerDone"

type Side = "Server" | "Client"

-- With a harness, r-engine starts none of the game's scripts: enabling one again does.
local function startScripts(root: Instance, side: Side)
	for _, source in root:GetDescendants() do
		if not source:IsA("BaseScript") or not source.Enabled then
			continue
		end
		local client = source.RunContext == Enum.RunContext.Client
			or (source.RunContext == Enum.RunContext.Legacy and source:IsA("LocalScript"))
		if client == (side == "Client") then
			source.Enabled = false
			source.Enabled = true
		end
	end
end

local function startGame(side: Side)
	if side == "Server" then
		startScripts(game:GetService("ServerScriptService"), side)
		startScripts(workspace, side)
		startScripts(ReplicatedStorage, side)
		return
	end
	startScripts(game:GetService("ReplicatedFirst"), side)
	startScripts(ReplicatedStorage, side)
	local playerScripts = Players.LocalPlayer:WaitForChild("PlayerScripts")
	for _, child in game:GetService("StarterPlayer").StarterPlayerScripts:GetChildren() do
		child:Clone().Parent = playerScripts
	end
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
	error(`gave up after {limit} s waiting for {what}`, 2)
end

-- A side that fails ends the run, so the other doesn't go on to report that it waited in vain.
local function run(context: any, side: Side)
	local test: { [string]: (any) -> () } = (require :: any)(ReplicatedStorage:WaitForChild(context.test))
	if typeof(test) ~= "table" or next(test) == nil then
		error("the test returns nothing to run: return the function Server, Client or both", 0)
	end
	for name, value in test do
		if (name ~= "Server" and name ~= "Client") or typeof(value) ~= "function" then
			error(`the test returns {typeof(value)} {name}: it can return the functions Server and Client`, 0)
		end
	end
	if test[side] == nil then
		return
	end
	local own: any = {
		StartGame = function()
			startGame(side)
		end,
		WaitFor = waitFor,
	}
	local passed = false
	local thread = task.spawn(function()
		test[side](setmetatable(own, { __index = context }))
		passed = true
	end)
	while coroutine.status(thread) ~= "dead" do
		task.wait()
	end
	if not passed then
		print("@done")
	end
end

return {
	Server = function(context: any)
		run(context, "Server")
		ReplicatedStorage:SetAttribute(SERVER_DONE, true)
	end,

	Client = function(context: any)
		run(context, "Client")
		while not ReplicatedStorage:GetAttribute(SERVER_DONE) do
			task.wait()
		end
		print("@done")
	end,

	-- The server alone, for its profile: r-engine profiles only the client of a pair.
	Run = function(context: any)
		task.delay(0.1, context.Join, { identity = { userId = 1, name = "Tester" } })
		run(context, "Server")
		print("@done")
	end,
}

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

return {
	Server = function(Context)
		bootServer(Context)
		local spinner = workspace:WaitForChild("Spinner") :: BasePart
		local start = spinner.CFrame.LookVector
		local origin = spinner.Position
		waitFor("the spinner to turn", function()
			return spinner.CFrame.LookVector:Dot(start) < 0.99
		end)
		assert((spinner.Position - origin).Magnitude < 0.01, "the spinner turned in place")
		print("@done")
	end,
	Client = function() end,
}

local HttpService = game:GetService("HttpService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local function find(names: { string }): Instance?
	local node: Instance = game
	for _, name in names do
		local child = node:FindFirstChild(name)
		if not child then
			return nil
		end
		node = child
	end
	return node
end

local CONFIG = [[return {
	testMatch = { "**/*.spec" },
	testPathIgnorePatterns = { "\\.engine\\.spec$", "ServerPackages", %s },
	setupFilesAfterEnv = { script:FindFirstChild("setup") },
}]]

-- Says which spec and test runs: a script that loops is stopped inside Jest, whose error names neither.
-- It also tells the harness, which notes what each spec costs and ends a run where nothing starts anymore.
local SETUP = [[local JestGlobals = require(script.JestGlobals.Value)
local spec = JestGlobals.expect.getState().testPath:GetFullName()
print(`@spec {spec}\t`)
script.Started:Invoke(spec)
JestGlobals.beforeEach(function()
	script.Started:Invoke(spec)
	print(`@spec {spec}\t{JestGlobals.expect.getState().currentTestName}`)
end)
return nil]]

-- `mise run test --engine-specs` runs the specs written for Roblox, to see which pass here now.
local ENGINE_CONFIG = [[return {
	testMatch = { "**/*.engine.spec" },
	testPathIgnorePatterns = { "ServerPackages" },
}]]

-- Jest ends a test after 5 seconds, but not a spec that waits as it loads.
local QUIET_SECONDS = 60

type Filter = {
	jest: { string },
	roots: { { string } },
	testPathPattern: string?,
	testNamePattern: string?,
	engineSpecs: boolean?,
	leaveOut: { string }?,
	WorkSeconds: () -> number,
}

return function(filter: Filter)
	-- By r-engine's work clock, which is the same on each run, however busy the machine is.
	local work: { [string]: number } = {}
	local current: string?
	local since = 0
	local heard = os.clock()
	local function started(spec: string?): nil
		heard = os.clock()
		if spec and spec == current then
			return nil
		end
		local now = filter.WorkSeconds()
		if current then
			work[current] = now - since
		end
		current, since = spec, now
		return nil
	end

	-- Once Jest is done, this is also how long what the tests left running has to fail in.
	local function endWhenQuiet()
		while os.clock() - heard < QUIET_SECONDS do
			task.wait(1)
		end
		print("@done")
	end

	local leftOut: { string } = {}
	for _, pattern in filter.leaveOut or ({} :: { string }) do
		table.insert(leftOut, ("%q"):format(pattern))
	end
	local everySpec = CONFIG:gsub("%%s", function()
		return table.concat(leftOut, ", ")
	end)
	local roots: { Instance } = {}
	local shared: { Instance } = {}
	for _, names in filter.roots do
		local root = find(names)
		if root then
			table.insert(if names[1] == "ReplicatedStorage" then shared else roots, root)
		end
	end
	table.move(roots, 1, #roots, #shared + 1, shared)
	roots = shared
	local jest = find(filter.jest)
	local globals = jest and jest.Parent and jest.Parent:FindFirstChild("JestGlobals")
	for _, root in roots do
		local config = Instance.new("ModuleScript")
		config.Name = "jest.config"
		config.Source = if filter.engineSpecs then ENGINE_CONFIG else everySpec
		if globals then
			local setup = Instance.new("ModuleScript")
			setup.Name = "setup"
			setup.Source = SETUP
			setup.Parent = config
			local link = Instance.new("ObjectValue")
			link.Name = "JestGlobals"
			link.Value = globals
			link.Parent = setup
			local starts = Instance.new("BindableFunction")
			starts.Name = "Started"
			starts.OnInvoke = started
			starts.Parent = setup
		end
		config.Parent = root
	end

	-- Without the setup file, nothing says that a test starts.
	local hearsTests = globals ~= nil and not filter.engineSpecs
	if hearsTests then
		task.spawn(endWhenQuiet)
	end

	-- Jest is where the project file puts it, which the type checker can't follow, so it is loaded through a
	-- require it takes for any value.
	local load: any = require
	local Jest = load(jest)
	local ok, result = Jest.runCLI(ReplicatedStorage, {
		ci = true,
		verbose = true,
		passWithNoTests = true,
		-- Jest's regex library matches only the first branch of a top-level `a|b`; a group takes them all.
		-- Jest types it as a list, as its CLI collects it, but runCLI takes the one pattern.
		testPathPattern = (if filter.testPathPattern then `(?:{filter.testPathPattern})` else nil) :: any,
		testNamePattern = filter.testNamePattern,
	}, roots):await()
	if not ok then
		error(tostring(result), 0)
	end

	started(nil)
	if next(work) then
		print(`@work {HttpService:JSONEncode(work)}`)
	end
	local results = result.results
	if not hearsTests then
		task.spawn(endWhenQuiet)
	end
	print(
		("@jest %d passed, %d failed, %d total"):format(
			results.numPassedTests,
			results.numFailedTests,
			results.numTotalTests
		)
	)
	-- From the counts, which hold whatever Jest's version: jest-lua 3.10 reports `success` inverted,
	-- which .baseplate/tooling/scripts/packages.ts fixes in the installed copy.
	if results.numFailedTests > 0 or results.numRuntimeErrorTestSuites > 0 or results.snapshot.failure then
		error("Jest: tests failed", 0)
	end
end

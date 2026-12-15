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
	testPathIgnorePatterns = { "\\.engine\\.spec$", "ServerPackages" },
}]]

-- `mise run test --engine-specs` runs the specs written for Roblox, to see which pass here now.
local ENGINE_CONFIG = [[return {
	testMatch = { "**/*.engine.spec" },
	testPathIgnorePatterns = { "ServerPackages" },
}]]

type Filter = {
	jest: { string },
	roots: { { string } },
	testPathPattern: string?,
	testNamePattern: string?,
	engineSpecs: boolean?,
}

return function(filter: Filter)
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
	for _, root in roots do
		local config = Instance.new("ModuleScript")
		config.Name = "jest.config"
		config.Source = if filter.engineSpecs then ENGINE_CONFIG else CONFIG
		config.Parent = root
	end

	-- Jest is where the project file puts it, which the type checker can't follow, so it is loaded through a
	-- require it takes for any value.
	local load: any = require
	local Jest = load(find(filter.jest))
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

	local results = result.results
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

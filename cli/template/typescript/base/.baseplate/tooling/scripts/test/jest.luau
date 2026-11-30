-- ree harness: runs every Jest spec in the game, except `*.engine.spec`, which need the real engine.
-- `.baseplate/tooling/scripts/test.ts` runs it; `mise run test:engine` runs all specs in Roblox Studio instead.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

-- The instance at these names from the DataModel, if the place has it yet.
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
	testPathIgnorePatterns = { "\\.engine\\.spec$" },
}]]

-- `filter` holds the testPathPattern and testNamePattern that `mise run test -- ...` was given, if any,
-- and, from the project file, where Jest is (`jest`) and the services and folders that hold code (`roots`).
return function(filter)
	local roots: { Instance } = {}
	local shared: { Instance } = {}
	for _, names in filter.roots do
		local root = find(names)
		if root then
			table.insert(if names[1] == "ReplicatedStorage" then shared else roots, root)
		end
	end
	-- Specs of the code both sides share come last.
	table.move(shared, 1, #shared, #roots + 1, roots)
	for _, root in roots do
		local config = Instance.new("ModuleScript")
		config.Name = "jest.config"
		config.Source = CONFIG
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
	if not results.success then
		error("Jest: tests failed", 0)
	end
end

local PathfindingService = game:GetService("PathfindingService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local afterEach = JestGlobals.afterEach
local describe = JestGlobals.describe
local expect = JestGlobals.expect
local it = JestGlobals.it

-- Away from the origin, where the game's own world and spawn are.
local AWAY = Vector3.new(1000, 0, 1000)

local made: { Instance } = {}

local function make(size: Vector3, position: Vector3): Part
	local part = Instance.new("Part")
	part.Anchored = true
	part.Size = size
	part.Position = AWAY + position
	part.Parent = workspace
	table.insert(made, part)

	return part
end

describe("PathfindingService, which r-engine doesn't emulate", function()
	afterEach(function()
		for _, instance in made do
			instance:Destroy()
		end

		table.clear(made)
	end)

	it("finds a way around a wall", function()
		make(Vector3.new(100, 1, 100), Vector3.zero)
		make(Vector3.new(2, 20, 40), Vector3.new(0, 10, 0))

		local path = PathfindingService:CreatePath()
		path:ComputeAsync(AWAY + Vector3.new(-20, 3, 0), AWAY + Vector3.new(20, 3, 0))

		expect(path.Status).toBe(Enum.PathStatus.Success)

		local around = false

		for _, waypoint in path:GetWaypoints() do
			if math.abs(waypoint.Position.Z - AWAY.Z) > 20 then
				around = true
			end
		end

		expect(around).toBe(true)
	end)
end)

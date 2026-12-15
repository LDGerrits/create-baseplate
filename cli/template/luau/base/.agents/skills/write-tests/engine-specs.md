# Engine specs

Name the file `<Name>.engine.spec.luau`; r-engine skips it. After writing or changing one, run `mise run test:engine` yourself.

This is where what r-engine doesn't emulate is tested, in the real engine. `mise run test` fails when code reaches an engine member r-engine doesn't emulate and names it; `Path:ComputeAsync` is one, and offline its path just comes back `NoPath`. The example builds a floor and a wall far from the origin, where they can't meet the game's own world or its spawn, asks for a path past the wall and checks that it goes around.

The tests run r-engine's physics, as `mise run play` does: test a touch or a fall in an end-to-end test, which runs only offline, and move it here only when it works in Studio but not there. Not in a spec: `mise run test:engine` runs every spec in Roblox too, and Open Cloud's execution session doesn't simulate physics, so a spec that waits on a touch or a fall passes only in Studio.

```luau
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
```

jest-roblox uses Roblox Studio when it finds it, and Open Cloud otherwise. From WSL, `mise run test:engine` points it at the newest Windows Studio; `JEST_ROBLOX_STUDIO_PATH` and `JEST_ROBLOX_PLUGINS_DIR` in `.env` pick another. Open Cloud needs the `ROBLOX_*` values there. `.baseplate/tooling/packages/starter/node_modules/@isentinel/jest-roblox/README.md` covers both.

r-engine emulates more with each release, and `create-baseplate upgrade` brings the new one. `mise run test --engine-specs` then runs each engine spec offline and says which pass there now, or what each still reaches; when one passes and still tests what it did in Roblox, rename it to `.spec`, so every check runs it.

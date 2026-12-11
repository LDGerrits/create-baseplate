# Engine specs

Name the file `<Name>.engine.spec.luau`; ree skips it. After writing or changing one, run `mise run test:engine` yourself.

This is where `Touched` and the death of a Humanoid that isn't a player's character are tested, in the real engine, which runs physics and every Humanoid. A spec drops an unanchored part onto a brick to fire `Touched` and sets a rig's `Health` to 0 to fire `Died`, then waits for the event on the engine's own clock. To test a service's own `Touched` handler, hand the brick to the service instead of connecting it in the spec, and check what the service did. Open Cloud's execution session doesn't simulate physics, so these specs need Studio; without it they time out.

```luau
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local afterEach = JestGlobals.afterEach
local describe = JestGlobals.describe
local expect = JestGlobals.expect
local it = JestGlobals.it

local made: { Instance } = {}
local function make<T>(instance: T & Instance): T
	table.insert(made, instance)
	instance.Parent = workspace
	return instance
end

-- Waits for `done` to hold, for at most `seconds` of the engine's own time.
local function waitUntil(done: () -> boolean, seconds: number): boolean
	local deadline = os.clock() + seconds
	while not done() and os.clock() < deadline do
		task.wait()
	end
	return done()
end

describe("Touched and Died, which only the real engine fires", function()
	afterEach(function()
		for _, instance in made do
			instance:Destroy()
		end
		table.clear(made)
	end)

	it("sees a part land on it", function()
		local brick = make(Instance.new("Part"))
		brick.Anchored = true
		brick.Size = Vector3.new(10, 1, 10)
		brick.Position = Vector3.new(0, 0, 0)

		local touchedBy: BasePart? = nil
		brick.Touched:Connect(function(other)
			touchedBy = other
		end)

		-- Physics runs in the engine: an unanchored part dropped onto it fires Touched.
		local falling = make(Instance.new("Part"))
		falling.Position = Vector3.new(0, 5, 0)

		expect(waitUntil(function()
			return touchedBy ~= nil
		end, 5)).toBe(true)
		expect(touchedBy).toBe(falling)
	end)

	it("kills a humanoid whose health reaches zero", function()
		local rig = make(
			game:GetService("Players")
				:CreateHumanoidModelFromDescriptionAsync(Instance.new("HumanoidDescription"), Enum.HumanoidRigType.R15)
		)
		local humanoid = rig:FindFirstChildOfClass("Humanoid") :: Humanoid
		local died = false
		humanoid.Died:Connect(function()
			died = true
		end)

		humanoid.Health = 0

		expect(waitUntil(function()
			return died
		end, 5)).toBe(true)
	end)
end)
```

jest-roblox uses Roblox Studio when it finds it, and Open Cloud otherwise. From WSL, `mise run test:engine` points it at the newest Windows Studio; `JEST_ROBLOX_STUDIO_PATH` and `JEST_ROBLOX_PLUGINS_DIR` in `.env` pick another. Open Cloud needs the `ROBLOX_*` values there. `.baseplate/tooling/packages/starter/node_modules/@isentinel/jest-roblox/README.md` covers both.

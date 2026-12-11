---
name: write-tests
description: Write or run this game's tests. Use when adding a spec, an end-to-end test or an engine spec, when a test fails, or when choosing between ree and real Studio.
---

# Write tests

<!-- when: starter=true -->
Every test runs in one of two engines:

- **ree**, an emulated Roblox engine: `mise run test`, a few seconds, offline. `mise run check` runs it.
  `mise run test -- <regex>` runs only the specs and end-to-end tests whose path matches; `mise run test -- -t <regex>` runs the tests whose name matches.
- **A real Roblox engine** through jest-roblox: `mise run test:engine`, about twenty seconds, in Studio or Open Cloud.

When the two disagree, the real engine is right. ree answers a call to a member it doesn't emulate with a stand-in of the right type (`false`, `0`, an empty table), never Roblox's answer, so `mise run test` fails any run that reaches one and names the member and where the game first used it: prove that behaviour in an engine spec instead.
<!-- end -->
<!-- when: starter=false -->
Tests run in **ree**, an emulated Roblox engine: `mise run test`, a few seconds, offline; `mise run check` runs it. `mise run test -- <regex>` runs only the specs whose path matches; `mise run test -- -t <regex>` runs the tests whose name matches. ree answers a call to a member it doesn't emulate with a stand-in of the right type (`false`, `0`, an empty table), never Roblox's answer, so `mise run test` fails any run that reaches one and names the member and where the project first used it.
<!-- end -->

ree runs on simulated time: a wait costs no real time, so an end-to-end test's `task.wait(10)` returns at once, and a test that passes quickly still waited. Each end-to-end test gets 300 simulated seconds; one still waiting then fails with `never printed "@done"`. A timer of a minute or two can be waited for. For a longer one (an hour, a day), split what one tick does into a function that takes the time (`now`), test that in a spec with times you choose, and leave the end-to-end test to prove only that the loop starts.
In a spec, pass the time in (`now`) rather than waiting: Jest's 5-second timeout counts simulated time too, and jest-lua has no `jest.setTimeout`.
In an end-to-end test the player has a character, as in Roblox: damaging or killing its Humanoid (`TakeDamage`, setting `Health`) fires `HealthChanged` and `Died`. Test `Touched`, and the death of a Humanoid that isn't a player's character, in an engine spec, which has an example: the tests run ree without physics, so `Touched` never fires. <!-- when: starter=true -->

AGENTS.md says which kind of test fits what you test. How to write each:

## Specs

<!-- when: starter=true -->
Jest tests, `<Name>.spec.luau` beside the code (in a feature, game system or platform module), with `describe`, `it`, `expect` and `jest` from `ReplicatedStorage.DevPackages.JestGlobals`. A service's spec, `<Name>Service.spec.luau` beside it, requires the service and calls its functions. So that state doesn't carry from one test to the next, require a fresh copy before each test (`jest.resetModules()`, then `require(script.Parent.<Name>Service)`), unless `AGENTS.md` says otherwise for a module it uses.
<!-- end -->
<!-- when: starter=false -->
Jest tests, `<Name>.spec.luau` beside the code, with `describe`, `it`, `expect` and `jest` from the project's JestGlobals package: require them the way its existing specs do. So that state doesn't carry from one test to the next, require a fresh copy of the module before each test (`jest.resetModules()`, then `require` it).
<!-- end -->

When a decision depends on the time, take `now: number?` as a parameter, as in `function Service.claim(userId: number, now: number?)`, so a spec passes its own times instead of waiting. Fall back to `os.time()` for anything saved or compared across servers (a daily reward, a cooldown that outlives a session): `os.clock()` counts from each server's own start and means nothing on another. Fall back to `os.clock()` only for durations within one server.

jest-lua follows Jest's API with Luau names: `expect(x).toBe(y)`, `toEqual`, `toBeNil`, `toThrow`, `jest.fn()`. Its docs: https://jsdotlua.github.io/jest-lua/.

<!-- when: starter=true -->
## End-to-end tests

A ree harness in `tests/e2e/<feature>.luau`, run with the server and one player's client in one process; `.baseplate/tooling/scripts/test.ts` runs every file there. Start one from this one, a daily reward's, which asks the server for the seconds left through the feature's remotes as a client would and checks the answer; put a test in it for each request a client sends:

```luau
--!nolint DeprecatedApi
-- ree doesn't run the game's scripts by itself: the test runs the ones it needs.
local function boot(Context: { ReadSource: (LuaSourceContainer) -> string }, source: LuaSourceContainer)
	local run = assert(loadstring(Context.ReadSource(source), "=" .. source:GetFullName()))
	setfenv(run, setmetatable({ script = source }, { __index = getfenv(0) }) :: any)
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

-- The server creates the remotes as its services load; Remo names each after its namespace.
local function remote(name: string): RemoteEvent
	return waitFor(`the dailyReward.{name} remote`, function(): RemoteEvent?
		for _, descendant in game:GetService("ReplicatedStorage"):GetDescendants() do
			if descendant.Name == `dailyReward.{name}` and descendant:IsA("RemoteEvent") then
				return descendant
			end
		end
		return nil
	end)
end

return {
	Server = function(Context)
		local ServerScriptService = game:GetService("ServerScriptService")
		boot(Context, ServerScriptService.currency.Currency)
		boot(Context, ServerScriptService.dailyreward.DailyReward)
	end,

	Client = function()
		local values = {}
		remote("changed").OnClientEvent:Connect(function(value)
			table.insert(values, value)
		end)
		remote("request"):FireServer()
		waitFor("the server's answer", function()
			return #values >= 1
		end)
		assert(values[1] == 0, `expected 0, got {values[1]}`)
		print("@done")
	end,
}
```


- `Server` runs the scripts of the systems the test needs with `boot`, each by its path in the game; keep `boot` as it is.
- `Client` talks to the server through the game's remotes, the way the real client would, and `assert`s on what comes back. Wait for what you expect with `waitFor`, not a fixed `task.wait`; to check that the server dropped something, wait a moment after the last answer you do expect.
- The test passes when the client prints `@done`. A failed `assert`, or any script error on either side, fails it.
- ree loads the player's character but runs no physics: it never walks or falls, and `Touched` never fires, so a test that waits for them times out. Call the handler a touch would call from a spec, and test the touch itself in an engine spec.
- To test that something survives a rejoin, give the test a player of its own, in `Server`: `local bob = { identity = { userId = 2, name = "Bob" } }`, then `local player = Context.Join(bob)`, change what is saved once the server has loaded it, `Context.Leave(player)`, wait until the server has let go of Bob, `Context.Join(bob)` again and check what loads. The client's own player can't come back once it left.
- To test what the player sees, mount the UI yourself: the client can't run a script's source in ree, so require the root and mount it as `Ui.client.luau` does (`Vide.mount(require(game:GetService("StarterPlayer").StarterPlayerScripts.app.App), Players.LocalPlayer.PlayerGui)`), then read the instances it mounts from `Players.LocalPlayer.PlayerGui`.

## Engine specs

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

jest-roblox uses Roblox Studio when it finds it, and Open Cloud otherwise. From WSL, `mise run test:engine` points it at the newest Windows Studio; `JEST_ROBLOX_STUDIO_PATH` and `JEST_ROBLOX_PLUGINS_DIR` in `.env` pick another. Open Cloud needs the `ROBLOX_*` values there. `node_modules/@isentinel/jest-roblox/README.md` covers both.
<!-- end -->

## When a test fails

`mise run test` prints each failing run's output, with the spec and line: each frame of a trace in the game's code is followed by its file, `→ src/server/shop/ShopService.spec.luau:22`. Fix the code or the test until it passes, or tell the user why it stays failing.
A test that fails only in ree while it passes in `mise run test:engine` is an emulation gap: make it an engine spec and tell the user. <!-- when: starter=true -->

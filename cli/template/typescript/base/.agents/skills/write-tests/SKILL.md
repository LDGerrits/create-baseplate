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
Jest tests written with `@rbxts/jest-globals`, beside the code: `<name>-service.spec.ts` beside `<name>-service.ts`. A spec constructs the service with `new` and calls its public methods.
<!-- end -->
<!-- when: starter=false -->
Jest tests, `<name>.spec.ts` beside the code, written with the project's Jest package (`@rbxts/jest` and its globals): import them the way its existing specs do.
<!-- end -->

When a decision depends on the time, take `now` as a parameter, so a spec passes its own times instead of waiting. Default it to `os.time()` for anything saved or compared across servers (a daily reward, a cooldown that outlives a session): `os.clock()` counts from each server's own start and means nothing on another. Default to `os.clock()` only for durations within one server.

<!-- when: starter=true -->
## End-to-end tests

A ree harness in `tests/e2e/<feature>.luau`, run with the server and one player's client in one process; `.baseplate/tooling/scripts/test.ts` runs every file there. Start one from this one, a daily reward's, which asks the server for the seconds left through the feature's remotes as a client would and checks the answer; put a test in it for each request a client sends:

```luau
--!nolint DeprecatedApi
local function bootServer(Context: { ReadSource: (LuaSourceContainer) -> string })
	local runtime = game:GetService("ServerScriptService").runtime
	local run = assert(loadstring(Context.ReadSource(runtime), "=" .. runtime:GetFullName()))
	setfenv(run, setmetatable({ script = runtime }, { __index = getfenv(0) }) :: any)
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

-- Flamework creates the feature's remotes as the server starts, in a folder named after its network file.
local NETWORK = "/daily-reward-network@DailyRewardNetwork"

local function remote(name: string): RemoteEvent
	return waitFor(`the daily-reward {name} remote`, function(): RemoteEvent?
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


- `Server` boots the game's own server script; keep `bootServer` as it is. A test of the world can also do its checks in `Server`, and print `@done` there.
- `Client` talks to the server through the game's remotes, the way the real client would, and `assert`s on what comes back. Wait for what you expect with `waitFor`, not a fixed `task.wait`.
- The test passes when the client prints `@done`. A failed `assert`, or any script error on either side, fails it.
- ree loads the player's character but runs no physics: it never walks or falls, and `Touched` never fires, so a test that waits for them times out. Call the handler a touch would call from a spec, and test the touch itself in an engine spec.
- To test that something survives a rejoin, give the test a player of its own, in `Server`: `local bob = { identity = { userId = 2, name = "Bob" } }`, then `local player = Context.Join(bob)`, change what is saved once the server has loaded it, `Context.Leave(player)`, wait until the server has let go of Bob, `Context.Join(bob)` again and check what loads. The client's own player can't come back once it left.
- The client can't run a script's source in ree, so a test of what the player sees can't boot `runtime.client.tsx`: test the controller's logic in a spec, and look at the UI through its stories.

## Engine specs

Name the file `<name>.engine.spec.ts`; ree skips it. After writing or changing one, run `mise run test:engine` yourself.

This is where `Touched` and the death of a Humanoid that isn't a player's character are tested, in the real engine, which runs physics and every Humanoid. A spec drops an unanchored part onto a brick to fire `Touched` and sets a rig's `Health` to 0 to fire `Died`, then waits for the event on the engine's own clock. To test a service's own `Touched` handler, hand the brick to the service instead of connecting it in the spec, and check what the service did. Open Cloud's execution session doesn't simulate physics, so these specs need Studio; without it they time out.

```ts
import { afterEach, describe, expect, it } from "@rbxts/jest-globals";
import { Players, Workspace } from "@rbxts/services";

describe("Touched and Died, which only the real engine fires", () => {
	const made = new Array<Instance>();
	const make = <T extends Instance>(instance: T): T => {
		made.push(instance);
		instance.Parent = Workspace;
		return instance;
	};

	// Waits for `done` to hold, for at most `seconds` of the engine's own time.
	const waitUntil = (done: () => boolean, seconds: number) => {
		const deadline = os.clock() + seconds;
		while (!done() && os.clock() < deadline) task.wait();
		return done();
	};

	afterEach(() => {
		for (const instance of made) instance.Destroy();
		made.clear();
	});

	it("sees a part land on it", () => {
		const brick = make(new Instance("Part"));
		brick.Anchored = true;
		brick.Size = new Vector3(10, 1, 10);
		brick.Position = Vector3.zero;

		let touchedBy: BasePart | undefined;
		brick.Touched.Connect((other) => {
			touchedBy = other;
		});

		// Physics runs in the engine: an unanchored part dropped onto it fires Touched.
		const falling = make(new Instance("Part"));
		falling.Position = new Vector3(0, 5, 0);

		expect(waitUntil(() => touchedBy !== undefined, 5)).toBe(true);
		expect(touchedBy).toBe(falling);
	});

	it("kills a humanoid whose health reaches zero", () => {
		const rig = make(
			Players.CreateHumanoidModelFromDescriptionAsync(new Instance("HumanoidDescription"), Enum.HumanoidRigType.R15),
		);
		const humanoid = rig.FindFirstChildOfClass("Humanoid") as Humanoid;
		let died = false;
		humanoid.Died.Connect(() => {
			died = true;
		});

		humanoid.Health = 0;

		expect(waitUntil(() => died, 5)).toBe(true);
	});
});
```

jest-roblox uses Roblox Studio when it finds it, and Open Cloud otherwise. From WSL, `mise run test:engine` points it at the newest Windows Studio; `JEST_ROBLOX_STUDIO_PATH` and `JEST_ROBLOX_PLUGINS_DIR` in `.env` pick another. Open Cloud needs the `ROBLOX_*` values there. `node_modules/@isentinel/jest-roblox/README.md` covers both.
<!-- end -->

## When a test fails

`mise run test` prints each failing run's output, with the spec and line. Fix the code or the test until it passes, or tell the user why it stays failing.
A test that fails only in ree while it passes in `mise run test:engine` is an emulation gap: make it an engine spec and tell the user. <!-- when: starter=true -->

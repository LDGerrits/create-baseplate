# Engine specs

Name the file `<Name>.engine.spec.luau`; r-engine skips it. After writing or changing one, run `mise run test:engine` yourself.

This is where what r-engine doesn't emulate is tested, in the real engine. `mise run test` fails when code reaches an engine member r-engine doesn't emulate and names it. What Roblox's servers know can't be emulated: offline, `GetProductInfoAsync` answers a made-up product for any ID. The example asks for a real one; test the IDs the game sells the same way, so a wrong one fails before a player finds it.

The tests run r-engine's physics, as `mise run play` does: test a touch or a fall in an end-to-end test, which runs only offline, and move it here only when it works in Studio but not there. Not in a spec: `mise run test:engine` runs every spec in Roblox too, and Open Cloud's execution session doesn't simulate physics, so a spec that waits on a touch or a fall passes only in Studio.

```luau
local MarketplaceService = game:GetService("MarketplaceService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local describe = JestGlobals.describe
local expect = JestGlobals.expect
local it = JestGlobals.it

-- One of Roblox's own places.
local CROSSROADS = 1818

describe("MarketplaceService, which Roblox's servers answer", function()
	it("knows an asset by its ID", function()
		local info = MarketplaceService:GetProductInfoAsync(CROSSROADS, Enum.InfoType.Asset)

		expect(info.Name).toBe("Crossroads")
		expect(info.AssetTypeId).toBe(Enum.AssetType.Place.Value)
	end)
end)
```

Give the command six minutes, or run it in the background: it gives up on a Studio that hangs after about five, and killed sooner it can leave that Studio running, hidden. It doesn't show what passing specs print; this writes it to a file: `mise run test:engine --gameOutput build/engine.log`.

jest-roblox uses Roblox Studio when it finds it, and Open Cloud otherwise. From WSL, `mise run test:engine` points it at the newest Windows Studio; `JEST_ROBLOX_STUDIO_PATH` and `JEST_ROBLOX_PLUGINS_DIR` in `.env` pick another. Open Cloud needs the `ROBLOX_*` values there. `.baseplate/tooling/packages/starter/node_modules/@isentinel/jest-roblox/README.md` covers both.

r-engine emulates more with each release, and `create-baseplate upgrade` brings the new one. `mise run test --engine-specs` then runs each engine spec offline and says which pass there now, or what each still reaches; when one passes and still tests what it did in Roblox, rename it to `.spec`, so every check runs it.

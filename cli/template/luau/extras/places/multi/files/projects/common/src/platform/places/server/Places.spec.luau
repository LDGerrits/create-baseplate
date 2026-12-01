local ReplicatedStorage = game:GetService("ReplicatedStorage")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local beforeEach = JestGlobals.beforeEach
local describe = JestGlobals.describe
local expect = JestGlobals.expect
local it = JestGlobals.it
local jest = JestGlobals.jest

type Place = { Name: string, PlaceId: number }

-- Pages that return these lists one after another, as GetGamePlacesAsync does.
local function pagesOf(lists: { { Place } }): Pages
	local index = 1
	local pages = { IsFinished = #lists <= 1 }
	function pages.GetCurrentPage(_self)
		return lists[index]
	end
	function pages.AdvanceToNextPageAsync(self)
		index += 1
		self.IsFinished = index >= #lists
	end
	return pages :: any -- a Pages can't be made in a spec
end

local function fakePlayer(name: string): Player
	return { Name = name } :: any -- a Player can't be made in a spec
end

describe("Places", function()
	local Places
	local reads: number
	local teleports: { { placeId: number, players: { Player } } }
	local failures: number
	local readFailures: number
	local onFailed: any
	local waits: { number }

	beforeEach(function()
		jest.resetModules()
		Places = require(script.Parent.Places)
		reads = 0
		teleports = {}
		failures = 0
		readFailures = 0
		onFailed = nil
		waits = {}
		Places.useRoblox({
			gamePlaces = function()
				if readFailures > 0 then
					readFailures -= 1
					error("HTTP 500")
				end
				reads += 1
				return pagesOf({
					{ { Name = "lobby", PlaceId = 101 } },
					{ { Name = "game", PlaceId = 102 } },
				})
			end,
			teleport = function(placeId, players)
				if failures > 0 then
					failures -= 1
					error("HTTP 503")
				end
				table.insert(teleports, { placeId = placeId, players = players })
				return {} :: any -- a TeleportAsyncResult can't be made in a spec
			end,
			onTeleportFailed = function(handler)
				onFailed = handler
			end,
			wait = function(seconds)
				table.insert(waits, seconds)
			end,
		})
	end)

	it("looks a place's ID up by name on every page, reading the places once", function()
		expect(Places.idOf("lobby")).toBe(101)
		expect(Places.idOf("game")).toBe(102)
		expect(reads).toBe(1)
	end)

	it("names the experience's places when it has none of that name", function()
		expect(function()
			Places.idOf("arena")
		end).toThrow('No place named "arena" in this experience; it has "game", "lobby"')
	end)

	it("teleports players to the place of that name", function()
		local player = fakePlayer("ana")
		expect(Places.teleport({ player }, "game")).never.toBeNil()
		expect(teleports).toEqual({ { placeId = 102, players = { player } } })
	end)

	it("retries a teleport that fails, a second apart", function()
		failures = 2
		expect(Places.teleport({ fakePlayer("ana") }, "game")).never.toBeNil()
		expect(#teleports).toBe(1)
		expect(waits).toEqual({ 1, 1 })
	end)

	it("gives up after five failed attempts", function()
		failures = 10
		expect(Places.teleport({ fakePlayer("ana") }, "game")).toBeNil()
		expect(#teleports).toBe(0)
		expect(failures).toBe(5)
	end)

	it("sends a player again when a teleport fails after it started, waiting longer when flooded", function()
		local player = fakePlayer("ana")
		Places.teleport({ player }, "game")
		onFailed(player, Enum.TeleportResult.Flooded, "flooded", 102, nil)
		onFailed(player, Enum.TeleportResult.Failure, "failed", 102, nil)
		expect(waits).toEqual({ 15, 1 })
		expect(#teleports).toBe(3)
		expect(teleports[3]).toEqual({ placeId = 102, players = { player } })
	end)

	it("doesn't send a player again when the teleport can't succeed, or has failed five times", function()
		local player = fakePlayer("ana")
		Places.teleport({ player }, "game")
		onFailed(player, Enum.TeleportResult.Unauthorized, "not allowed", 102, nil)
		expect(#teleports).toBe(1)
		Places.teleport({ player }, "game")
		for _ = 1, 6 do
			onFailed(player, Enum.TeleportResult.Failure, "failed", 102, nil)
		end
		expect(#teleports).toBe(7)
	end)

	it("leaves alone a teleport it didn't start", function()
		Places.teleport({ fakePlayer("ana") }, "game")
		onFailed(fakePlayer("bo"), Enum.TeleportResult.Failure, "failed", 103, nil)
		expect(#teleports).toBe(1)
		expect(waits).toEqual({})
	end)

	it("reads the places again when reading them fails", function()
		readFailures = 2
		expect(Places.idOf("lobby")).toBe(101)
		expect(waits).toEqual({ 1, 1 })
	end)

	it("fails a lookup when the places can't be read five times", function()
		readFailures = 10
		expect(function()
			Places.idOf("lobby")
		end).toThrow("Couldn't read the experience's places")
		expect(readFailures).toBe(5)
	end)
end)

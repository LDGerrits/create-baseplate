local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local beforeEach = JestGlobals.beforeEach
local describe = JestGlobals.describe
local expect = JestGlobals.expect
local it = JestGlobals.it

local PlayerData = require(script.Parent.PlayerData)
local PlayerDataService = require(script.Parent.PlayerDataService)

local function fakePlayer(userId: number): Player
	return { UserId = userId, Parent = game, Kick = function() end } :: any -- a Player can't be made in a spec
end

-- Lapis and its mock DataStore move only on RunService.PostSimulation, which fires only while physics
-- runs. It does in ree, Studio's play mode and a live server, but not in an Open Cloud execution
-- session (`mise run test:engine` in CI), where a load would wait forever; there these skip.
local function whileSimulating(name: string, tests: () -> ())
	if RunService:IsRunning() then
		describe(name, tests)
	else
		describe.skip(name, tests)
	end
end

-- The service is loaded once, not afresh for each test with jest.resetModules: Lapis keeps its config
-- (the mock DataStore) in its module and starts an autosave and a BindToClose when it loads, and a
-- reload would lose the one and start another of the other. Each test uses its own collection.
describe("PlayerDataService", function()
	local collections = 0
	beforeEach(function()
		collections += 1
		PlayerDataService.useMockCollection(`Test_{collections}`)
	end)

	whileSimulating("with data loaded", function()
		it("starts a new player with the defaults", function()
			expect(PlayerDataService.load(1)).toBe(true)
			expect(PlayerDataService.get(1)).toEqual(PlayerData.DEFAULT)
		end)

		it("loads data saved by an earlier version", function()
			-- Saved before any migration existed, when a player's data was only this.
			PlayerDataService.seed(7, { coins = 5 })
			expect(PlayerDataService.load(7)).toBe(true)
			expect(PlayerDataService.get(7)).toEqual({ coins = 5 })
		end)

		it("keeps an update after the player leaves and rejoins", function()
			PlayerDataService.load(1)
			PlayerDataService.update(1, function(data)
				local changed = table.clone(data)
				changed.coins += 5
				return changed
			end)
			PlayerDataService.release(1)
			expect(PlayerDataService.get(1)).toBeNil()
			PlayerDataService.load(1)
			expect(PlayerDataService.get(1)).toMatchObject({ coins = 5 })
		end)

		it("announces a player's data once it has loaded", function()
			local player = fakePlayer(20)
			local heard: { PlayerData.PlayerData } = {}
			local connection = PlayerDataService.loaded:Connect(function(who, data)
				if who == player then
					table.insert(heard, data)
				end
			end)
			local before = {}
			PlayerDataService.whenLoaded(player, function(_, data)
				table.insert(before, data)
			end)
			expect(before).toEqual({})
			PlayerDataService.join(player)
			connection:Disconnect()
			expect(heard).toEqual({ PlayerDataService.get(20) })
			expect(before).toEqual({ PlayerDataService.get(20) })
		end)

		it("runs a whenLoaded callback at once for a player who has loaded", function()
			local player = fakePlayer(21)
			PlayerDataService.join(player)
			local called = false
			PlayerDataService.whenLoaded(player, function()
				called = true
			end)
			expect(called).toBe(true)
		end)

		it("drops a whenLoaded callback of a player who leaves first", function()
			local player = fakePlayer(22)
			local called = false
			PlayerDataService.whenLoaded(player, function()
				called = true
			end)
			PlayerDataService.release(22)
			PlayerDataService.join(player)
			expect(called).toBe(false)
		end)
	end)

	it("changes nothing for a player who isn't loaded", function()
		expect(PlayerDataService.update(2, function(data)
			return data
		end)).toBe(false)
	end)
end)

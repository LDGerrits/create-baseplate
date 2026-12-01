local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local beforeEach = JestGlobals.beforeEach
local describe = JestGlobals.describe
local expect = JestGlobals.expect
local it = JestGlobals.it

local PlayerData = require(ReplicatedStorage.Shared.game.playerdata.PlayerData)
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
			PlayerDataService.seed(7, { coins = 5, purchaseIds = {} })
			expect(PlayerDataService.load(7)).toBe(true)
			expect(PlayerDataService.get(7)).toEqual({ coins = 5, purchaseIds = {} })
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

		it("sends a player their data once it has loaded, and once per frame after updates", function()
			local player = fakePlayer(23)
			local sent: { PlayerData.PlayerData } = {}
			local function send(to: Player, data: PlayerData.PlayerData)
				if to == player then
					table.insert(sent, data)
				end
			end
			PlayerDataService.join(player)
			PlayerDataService.flush(send)
			expect(sent).toEqual({ PlayerData.DEFAULT })

			for _ = 1, 3 do
				PlayerDataService.update(23, function(data)
					local changed = table.clone(data)
					changed.coins += 1
					return changed
				end)
			end
			PlayerDataService.flush(send)
			expect(#sent).toBe(2)
			expect(sent[2].coins).toBe(3)
		end)

		it("sends nothing when an update changes nothing, or the player left", function()
			local player = fakePlayer(24)
			local sent = 0
			local function send(to: Player)
				if to == player then
					sent += 1
				end
			end
			PlayerDataService.join(player)
			PlayerDataService.flush(send)
			PlayerDataService.update(24, function(data)
				return data
			end)
			PlayerDataService.flush(send)
			expect(sent).toBe(1)

			PlayerDataService.update(24, function(data)
				local changed = table.clone(data)
				changed.coins = 1
				return changed
			end)
			PlayerDataService.release(24)
			PlayerDataService.flush(send)
			expect(sent).toBe(1)
		end)

		it("saves the data and returns what it saved", function()
			PlayerDataService.load(3)
			PlayerDataService.update(3, function(data)
				local changed = table.clone(data)
				changed.coins = 7
				return changed
			end)
			expect(PlayerDataService.saveAsync(3)).toMatchObject({ coins = 7 })
		end)
	end)

	it("saves nothing for a player who isn't loaded", function()
		expect(PlayerDataService.saveAsync(4)).toBeNil()
	end)

	it("changes nothing for a player who isn't loaded", function()
		expect(PlayerDataService.update(2, function(data)
			return data
		end)).toBe(false)
	end)
end)

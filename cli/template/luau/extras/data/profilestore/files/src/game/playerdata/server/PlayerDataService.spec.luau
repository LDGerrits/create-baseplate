local ReplicatedStorage = game:GetService("ReplicatedStorage")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local beforeAll = JestGlobals.beforeAll
local describe = JestGlobals.describe
local expect = JestGlobals.expect
local it = JestGlobals.it

local PlayerData = require(ReplicatedStorage.Shared.game.playerdata.PlayerData)
local PlayerDataService = require(script.Parent.PlayerDataService)

local function fakePlayer(userId: number): Player
	return { UserId = userId, Parent = game, Kick = function() end } :: any -- a Player can't be made in a spec
end

-- The service is loaded once, not afresh for each test with jest.resetModules: ProfileStore starts a
-- thread when it loads, which Jest stops with an error when it runs on after the test that loaded it.
-- So each test uses its own player, whose profile no other test touches.
describe("PlayerDataService", function()
	beforeAll(function()
		PlayerDataService.useMockStore()
	end)

	it("starts a new player with the defaults", function()
		expect(PlayerDataService.load(1)).toBe(true)
		expect(PlayerDataService.get(1)).toEqual(PlayerData.DEFAULT)
	end)

	it("keeps an update after the player leaves and rejoins", function()
		PlayerDataService.load(2)
		PlayerDataService.update(2, function(data)
			local changed = table.clone(data)
			changed.coins += 5
			return changed
		end)
		PlayerDataService.release(2)
		expect(PlayerDataService.get(2)).toBeNil()
		PlayerDataService.load(2)
		expect(PlayerDataService.get(2)).toMatchObject({ coins = 5 })
	end)

	it("loads data saved by an earlier version", function()
		-- Saved when a player's data was only coins. A field added since is the default's, from Reconcile.
		PlayerDataService.seed(4, { coins = 5 })
		expect(PlayerDataService.load(4)).toBe(true)
		expect(PlayerDataService.get(4)).toEqual({ coins = 5, purchaseIds = {} })
	end)

	it("changes nothing for a player who isn't loaded", function()
		expect(PlayerDataService.update(3, function(data)
			return data
		end)).toBe(false)
	end)

	it("announces a player's data once it has loaded", function()
		local player = fakePlayer(10)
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
		expect(heard).toEqual({ PlayerDataService.get(10) })
		expect(before).toEqual({ PlayerDataService.get(10) })
	end)

	it("runs a whenLoaded callback at once for a player who has loaded", function()
		local player = fakePlayer(11)
		PlayerDataService.join(player)
		local called = false
		PlayerDataService.whenLoaded(player, function()
			called = true
		end)
		expect(called).toBe(true)
	end)

	it("drops a whenLoaded callback of a player who leaves first", function()
		local player = fakePlayer(12)
		local called = false
		PlayerDataService.whenLoaded(player, function()
			called = true
		end)
		PlayerDataService.release(12)
		PlayerDataService.join(player)
		expect(called).toBe(false)
	end)
	it("sends a player their data once it has loaded, and once per frame after updates", function()
		local player = fakePlayer(13)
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
			PlayerDataService.update(13, function(data)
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
		local player = fakePlayer(14)
		local sent = 0
		local function send(to: Player)
			if to == player then
				sent += 1
			end
		end
		PlayerDataService.join(player)
		PlayerDataService.flush(send)
		PlayerDataService.update(14, function(data)
			return data
		end)
		PlayerDataService.flush(send)
		expect(sent).toBe(1)

		PlayerDataService.update(14, function(data)
			local changed = table.clone(data)
			changed.coins = 1
			return changed
		end)
		PlayerDataService.release(14)
		PlayerDataService.flush(send)
		expect(sent).toBe(1)
	end)

	it("saves the data and returns what the save wrote", function()
		PlayerDataService.load(5)
		PlayerDataService.update(5, function(data)
			local changed = table.clone(data)
			changed.coins = 7
			return changed
		end)
		local saved = PlayerDataService.saveAsync(5)
		expect(saved).toMatchObject({ coins = 7 })
	end)

	it("saves nothing for a player who isn't loaded", function()
		expect(PlayerDataService.saveAsync(6)).toBeNil()
	end)
end)

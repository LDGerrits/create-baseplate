local ReplicatedStorage = game:GetService("ReplicatedStorage")
local SoundService = game:GetService("SoundService")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local afterEach = JestGlobals.afterEach
local describe = JestGlobals.describe
local expect = JestGlobals.expect
local it = JestGlobals.it

local Sound = require(script.Parent.Sound)

local CLICK = "rbxasset://sounds/volume_slider.ogg"
local TRACK = "rbxasset://sounds/action_jump.mp3"

local function soundsIn(name: string): { Sound }
	local sounds = {}
	local soundGroup = SoundService:FindFirstChild(name)
	if soundGroup ~= nil then
		for _, child in soundGroup:GetChildren() do
			if child:IsA("Sound") then
				table.insert(sounds, child)
			end
		end
	end
	return sounds
end

describe("Sound", function()
	afterEach(function()
		for _, name in { "Music", "Effects", "UI" } do
			local soundGroup = SoundService:FindFirstChild(name)
			if soundGroup ~= nil then
				soundGroup:Destroy()
			end
		end
	end)

	it("makes a group under SoundService on first use, and sets its volume", function()
		expect(SoundService:FindFirstChild("Effects")).toBeNil()
		Sound.setVolume("Effects", 0.25)
		local effects = SoundService:FindFirstChild("Effects")
		expect(effects and effects:IsA("SoundGroup")).toBe(true)
		expect(Sound.volume("Effects")).toBeCloseTo(0.25)
		expect(Sound.volume("Music")).toBe(1)
	end)

	it("uses a group the game already has", function()
		local own = Instance.new("SoundGroup")
		own.Name = "Music"
		own.Volume = 0.5
		own.Parent = SoundService
		expect(Sound.volume("Music")).toBe(0.5)
		Sound.play(TRACK, "Music")
		expect(#own:GetChildren()).toBe(1)
	end)

	it("reuses one Sound per id, in its group, and plays a copy each time", function()
		local played: { Sound } = {}
		Sound.setPlayLocal(function(sound)
			table.insert(played, sound)
		end)
		Sound.play(CLICK, "UI")
		Sound.play(CLICK, "UI")
		local sounds = soundsIn("UI")
		expect(#sounds).toBe(1)
		expect(played).toEqual({ sounds[1], sounds[1] })
		expect(sounds[1].SoundId).toBe(CLICK)
		expect(sounds[1].SoundGroup).toBe(SoundService:FindFirstChild("UI"))
	end)

	it("plays one music track at a time, looped", function()
		Sound.play(TRACK, "Music")
		Sound.play(CLICK, "Music")
		local playing = {}
		for _, sound in soundsIn("Music") do
			expect(sound.Looped).toBe(true)
			if sound.Playing then
				table.insert(playing, sound.SoundId)
			end
		end
		expect(playing).toEqual({ CLICK })
		Sound.stop("Music")
		for _, sound in soundsIn("Music") do
			expect(sound.Playing).toBe(false)
		end
	end)
end)

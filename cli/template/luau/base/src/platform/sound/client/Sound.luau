--!strict
-- The game's 2D sounds on this client, each in one of three sound groups whose volume a settings
-- screen can drive: Music, Effects and UI. The groups live under SoundService, made on first use;
-- one the game already has there, by name, is used as it is. A group made here starts at volume 1
-- (SoundGroup's default is 0.5), so each sound plays at its own volume.

local SoundService = game:GetService("SoundService")

local Sound = {}

export type Group = "Music" | "Effects" | "UI"

-- Plays a copy of a sound on this client. PlayLocalSound works only on a client, and specs run as the
-- server, so a spec gives its own with `Sound.setPlayLocal`.
local playLocal = function(sound: Sound)
	SoundService:PlayLocalSound(sound)
end

function Sound.setPlayLocal(given: (sound: Sound) -> ())
	playLocal = given
end

local function group(name: Group): SoundGroup
	local existing = SoundService:FindFirstChild(name)
	if existing ~= nil and existing:IsA("SoundGroup") then
		return existing
	end
	local made = Instance.new("SoundGroup")
	made.Name = name
	made.Volume = 1
	made.Parent = SoundService
	return made
end

-- One Sound per id and group, kept in the group and reused by every play.
local function soundIn(soundGroup: SoundGroup, soundId: string): Sound
	local existing = soundGroup:FindFirstChild(soundId)
	if existing ~= nil and existing:IsA("Sound") then
		return existing
	end
	local made = Instance.new("Sound")
	made.Name = soundId
	made.SoundId = soundId
	made.SoundGroup = soundGroup
	made.Parent = soundGroup
	return made
end

-- Plays a sound on this client. Music plays one track at a time, looped: a new one stops the last,
-- and the one already playing carries on. Effects and UI play a copy each time, so a quick second
-- click overlaps the first instead of cutting it off.
function Sound.play(soundId: string, groupName: Group)
	local soundGroup = group(groupName)
	local sound = soundIn(soundGroup, soundId)
	if groupName ~= "Music" then
		playLocal(sound)
		return
	end
	for _, other in soundGroup:GetChildren() do
		if other ~= sound and other:IsA("Sound") then
			other:Stop()
		end
	end
	sound.Looped = true
	if not sound.Playing then
		sound:Play()
	end
end

-- Stops what the group's own sounds play, such as the music. A copy that Effects or UI play ends
-- by itself.
function Sound.stop(groupName: Group)
	for _, sound in group(groupName):GetChildren() do
		if sound:IsA("Sound") then
			sound:Stop()
		end
	end
end

-- A group's volume, from 0 (silent) to 1 (as recorded); it multiplies each of its sounds' own.
function Sound.volume(groupName: Group): number
	return group(groupName).Volume
end

function Sound.setVolume(groupName: Group, volume: number)
	group(groupName).Volume = volume
end

return Sound

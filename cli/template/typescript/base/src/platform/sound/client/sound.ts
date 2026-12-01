import { SoundService } from "@rbxts/services";

/**
 * The sound groups of the game's 2D sounds on this client, whose volume a settings screen can drive.
 * They live under SoundService, made on first use; one the game already has there, by name, is used
 * as it is.
 */
export type SoundGroupName = "Music" | "Effects" | "UI";

/**
 * Plays a copy of a sound on this client. PlayLocalSound works only on a client, and specs run as
 * the server, so a spec gives its own with `setPlayLocal`.
 */
let playLocal = (sound: Sound) => {
	SoundService.PlayLocalSound(sound);
};

export function setPlayLocal(given: (sound: Sound) => void) {
	playLocal = given;
}

function group(name: SoundGroupName): SoundGroup {
	const existing = SoundService.FindFirstChild(name);
	if (existing?.IsA("SoundGroup")) return existing;
	const made = new Instance("SoundGroup");
	made.Name = name;
	// SoundGroup's default is 0.5; at 1 each sound plays at its own volume.
	made.Volume = 1;
	made.Parent = SoundService;
	return made;
}

/** One Sound per id and group, kept in the group and reused by every play. */
function soundIn(soundGroup: SoundGroup, soundId: string): Sound {
	const existing = soundGroup.FindFirstChild(soundId);
	if (existing?.IsA("Sound")) return existing;
	const made = new Instance("Sound");
	made.Name = soundId;
	made.SoundId = soundId;
	made.SoundGroup = soundGroup;
	made.Parent = soundGroup;
	return made;
}

/**
 * Plays a sound on this client. Music plays one track at a time, looped: a new one stops the last,
 * and the one already playing carries on. Effects and UI play a copy each time, so a quick second
 * click overlaps the first instead of cutting it off.
 */
export function playSound(soundId: string, groupName: SoundGroupName) {
	const soundGroup = group(groupName);
	const sound = soundIn(soundGroup, soundId);
	if (groupName !== "Music") {
		playLocal(sound);
		return;
	}
	for (const other of soundGroup.GetChildren()) {
		if (other !== sound && other.IsA("Sound")) other.Stop();
	}
	sound.Looped = true;
	if (!sound.Playing) sound.Play();
}

/** Stops what the group's own sounds play, such as the music. A copy that Effects or UI play ends by itself. */
export function stopSounds(groupName: SoundGroupName) {
	for (const sound of group(groupName).GetChildren()) {
		if (sound.IsA("Sound")) sound.Stop();
	}
}

/** A group's volume, from 0 (silent) to 1 (as recorded); it multiplies each of its sounds' own. */
export function getVolume(groupName: SoundGroupName): number {
	return group(groupName).Volume;
}

export function setVolume(groupName: SoundGroupName, volume: number) {
	group(groupName).Volume = volume;
}

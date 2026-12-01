import { afterEach, describe, expect, it } from "@rbxts/jest-globals";
import { SoundService } from "@rbxts/services";
import { getVolume, playSound, setPlayLocal, setVolume, stopSounds } from "./sound";

const CLICK = "rbxasset://sounds/volume_slider.ogg";
const TRACK = "rbxasset://sounds/action_jump.mp3";

function soundsIn(name: string): Sound[] {
	const soundGroup = SoundService.FindFirstChild(name);
	if (soundGroup === undefined) return [];
	return soundGroup.GetChildren().filter((child): child is Sound => child.IsA("Sound"));
}

describe("sound", () => {
	afterEach(() => {
		for (const name of ["Music", "Effects", "UI"]) SoundService.FindFirstChild(name)?.Destroy();
	});

	it("makes a group under SoundService on first use, and sets its volume", () => {
		expect(SoundService.FindFirstChild("Effects")).toBeUndefined();
		setVolume("Effects", 0.25);
		expect(SoundService.FindFirstChild("Effects")?.IsA("SoundGroup")).toBe(true);
		expect(getVolume("Effects")).toBeCloseTo(0.25);
		expect(getVolume("Music")).toBe(1);
	});

	it("uses a group the game already has", () => {
		const own = new Instance("SoundGroup");
		own.Name = "Music";
		own.Volume = 0.5;
		own.Parent = SoundService;
		expect(getVolume("Music")).toBe(0.5);
		playSound(TRACK, "Music");
		expect(own.GetChildren().size()).toBe(1);
	});

	it("reuses one Sound per id, in its group, and plays a copy each time", () => {
		const played: Sound[] = [];
		setPlayLocal((sound) => played.push(sound));
		playSound(CLICK, "UI");
		playSound(CLICK, "UI");
		const sounds = soundsIn("UI");
		expect(sounds.size()).toBe(1);
		expect(played).toEqual([sounds[0], sounds[0]]);
		expect(sounds[0]?.SoundId).toBe(CLICK);
		expect(sounds[0]?.SoundGroup).toBe(SoundService.FindFirstChild("UI"));
	});

	it("plays one music track at a time, looped", () => {
		playSound(TRACK, "Music");
		playSound(CLICK, "Music");
		const sounds = soundsIn("Music");
		expect(sounds.every((sound) => sound.Looped)).toBe(true);
		expect(sounds.filter((sound) => sound.Playing).map((sound) => sound.SoundId)).toEqual([CLICK]);
		stopSounds("Music");
		expect(sounds.some((sound) => sound.Playing)).toBe(false);
	});
});

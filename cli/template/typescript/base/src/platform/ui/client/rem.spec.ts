import { describe, expect, it } from "@rbxts/jest-globals";
import { BASE_REM, remFor } from "./rem";

describe("remFor", () => {
	it("is the base rem at 1080p", () => {
		expect(remFor(new Vector2(1920, 1080))).toBe(BASE_REM);
	});

	it("grows with a larger screen", () => {
		expect(remFor(new Vector2(3840, 2160))).toBe(BASE_REM * 2);
	});

	it("scales an ultra-wide screen by its height", () => {
		expect(remFor(new Vector2(3440, 1080))).toBe(BASE_REM);
	});

	it("shrinks half as fast below 1080p, so a phone stays readable", () => {
		// A phone held sideways: the height is 36% of 1080p, the rem 68% of the base.
		expect(remFor(new Vector2(844, 390))).toBe(11);
	});

	it("never drops below 8 pixels", () => {
		expect(remFor(new Vector2(100, 50))).toBe(8);
	});
});

import type { ConfigInput } from "@isentinel/jest-roblox";

export default {
	placeFile: "./build/test.rbxl",
	rojoProject: "test.project.json",
	formatters: ["agent"],
} satisfies ConfigInput;

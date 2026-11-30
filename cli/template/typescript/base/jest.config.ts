import type { ConfigInput } from "@isentinel/jest-roblox";

// Type only: jest-roblox is installed in .baseplate/tooling/node_modules, which this file cannot import from at run time.
export default {
	placeFile: "./build/test.rbxl",
	// The whole game as the tests in ree see it, with the loadstring() Jest needs.
	rojoProject: "test.project.json",
	formatters: ["agent"],
} satisfies ConfigInput;

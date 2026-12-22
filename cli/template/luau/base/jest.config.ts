import fs from "node:fs";
import type { ConfigInput } from "@isentinel/jest-roblox";
import { gameModel } from "./.baseplate/tooling/lib/game.ts";

const sourceFolders = gameModel()
	.mounts.map((mount) => mount.path)
	.filter((mount) => fs.statSync(mount, { throwIfNoEntry: false })?.isDirectory());

export default {
	placeFile: "./build/test.rbxl",
	rojoProject: "test.project.json",
	jestPath: "ReplicatedStorage/DevPackages/Jest",
	sourceMap: false,
	luauRoots: sourceFolders,
	formatters: ["agent"],
	test: {
		testMatch: ["**/*.spec.luau"],
	},
} satisfies ConfigInput;

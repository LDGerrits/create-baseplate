import fs from "node:fs";
import type { ConfigInput } from "@isentinel/jest-roblox";
import { gameModel } from "../../.baseplate/tooling/lib/game.ts";

const root = new URL("../../", import.meta.url);
const sourceFolders = gameModel()
	.mounts.filter((mount) => mount.place === "PLACE")
	.map((mount) => mount.path)
	.filter((mount) => fs.statSync(new URL(mount, root), { throwIfNoEntry: false })?.isDirectory());

export default {
	rootDir: "../..",
	placeFile: "projects/PLACE/build/test.rbxl",
	rojoProject: "test.PLACE.project.json",
	jestPath: "ReplicatedStorage/DevPackages/Jest",
	sourceMap: false,
	luauRoots: sourceFolders,
	formatters: ["agent"],
	test: {
		testMatch: ["**/*.spec.luau"],
	},
} satisfies ConfigInput;

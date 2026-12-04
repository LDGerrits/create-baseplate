import fs from "node:fs";
import type { ConfigInput } from "@isentinel/jest-roblox";
import { pathsIn } from "../../.baseplate/tooling/lib/rojo-project.ts";

const root = new URL("../../", import.meta.url);
const project = "test.PLACE.project.json";
const projectFile = new URL(project, root);
const sourceFolders = pathsIn(fs.existsSync(projectFile) ? JSON.parse(fs.readFileSync(projectFile, "utf8")) : {}).filter(
	(mount) => {
		const at = new URL(mount, root);
		return /^projects\/[^/]+\/src\//.test(mount) && fs.existsSync(at) && fs.statSync(at).isDirectory();
	},
);

export default {
	rootDir: "../..",
	placeFile: "projects/PLACE/build/test.rbxl",
	rojoProject: project,
	jestPath: "ReplicatedStorage/DevPackages/Jest",
	sourceMap: false,
	luauRoots: sourceFolders,
	formatters: ["agent"],
	test: {
		testMatch: ["**/*.spec.luau"],
	},
} satisfies ConfigInput;

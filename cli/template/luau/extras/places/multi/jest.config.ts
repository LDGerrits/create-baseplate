import fs from "node:fs";
import type { ConfigInput } from "@isentinel/jest-roblox";
import { pathsIn } from "../../.baseplate/tooling/scripts/rojo-project.ts";

// jest-roblox matches the folders it runs against the project's $path strings as written, which in
// this place's own project files start with ../. So it runs from the repo root, on the root's copy of
// the place's project (test.PLACE.project.json, which `mise run generate` writes), and gets the
// game's own folders that project mounts from the source folders (Rogen mounts each routed folder on
// its own), each a project whose specs sit beside its code. Wally's package folders are left out.
const root = new URL("../../", import.meta.url);
const project = "test.PLACE.project.json";
const projectFile = new URL(project, root);
// A folder Rogen splits, such as one whose shared specs this place leaves out, is mounted file by
// file; those files are code, never specs, so they need no project of their own.
const sourceFolders = pathsIn(fs.existsSync(projectFile) ? JSON.parse(fs.readFileSync(projectFile, "utf8")) : {}).filter(
	(mount) => {
		const at = new URL(mount, root);
		return /^projects\/[^/]+\/src\//.test(mount) && fs.existsSync(at) && fs.statSync(at).isDirectory();
	},
);

// Type only: jest-roblox is installed in .baseplate/tooling/node_modules, which this file cannot import from at run time.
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

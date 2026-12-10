import fs from "node:fs";
import type { ConfigInput } from "@isentinel/jest-roblox";
import { pathsIn } from "../../.baseplate/tooling/lib/rojo-project.ts";

const project = "test.PLACE.project.json";
const fromRoot = (file: string) => new URL(`../../${file}`, import.meta.url);
// A mount the project marks optional has no folder when the place has no code there.
const compiledFolders = pathsIn(JSON.parse(fs.readFileSync(fromRoot(project), "utf8"))).filter(
	(mount) => mount.startsWith("out/") && fs.existsSync(fromRoot(mount)),
);

export default {
	rootDir: "../..",
	placeFile: "projects/PLACE/build/test.rbxl",
	rojoProject: project,
	luauRoots: compiledFolders,
	formatters: ["agent"],
} satisfies ConfigInput;

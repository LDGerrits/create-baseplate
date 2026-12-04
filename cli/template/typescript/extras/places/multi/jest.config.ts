import fs from "node:fs";
import type { ConfigInput } from "@isentinel/jest-roblox";
import { pathsIn } from "../../.baseplate/tooling/lib/rojo-project.ts";

const project = "test.PLACE.project.json";
const compiledFolders = pathsIn(JSON.parse(fs.readFileSync(new URL(`../../${project}`, import.meta.url), "utf8"))).filter(
	(mount) => mount.startsWith("out/"),
);

export default {
	rootDir: "../..",
	placeFile: "projects/PLACE/build/test.rbxl",
	rojoProject: project,
	luauRoots: compiledFolders,
	formatters: ["agent"],
} satisfies ConfigInput;

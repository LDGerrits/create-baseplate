// A step of `mise run check`: fails when the project's Rokit, Aftman or Foreman file and mise.toml
// pin a tool at different versions.
import fs from "node:fs";
import path from "node:path";
import { gameRoot } from "../hooks/game.ts";
import { managerPins, pinDrift } from "./tool-pins.ts";

const root = gameRoot();
const found = managerPins(root);
if (found !== undefined) {
	const problems = pinDrift(found.file, found.pins, fs.readFileSync(path.join(root, "mise.toml"), "utf8"));
	for (const problem of problems) console.log(`✗ ${problem}`);
	if (problems.length > 0) process.exit(1);
}

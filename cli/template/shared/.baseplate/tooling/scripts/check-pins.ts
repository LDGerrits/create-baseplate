import fs from "node:fs";
import path from "node:path";
import { gameRoot } from "../lib/game.ts";
import { kitToolProblems, managerPins, pinDrift } from "../lib/tool-pins.ts";

const root = gameRoot();
const found = managerPins(root);
const problems = [
	...(found === undefined
		? []
		: pinDrift(found.file, found.pins, fs.readFileSync(path.join(root, "mise.toml"), "utf8"))),
	...kitToolProblems(root),
];
for (const problem of problems) console.log(`✗ ${problem}`);
if (problems.length > 0) process.exit(1);

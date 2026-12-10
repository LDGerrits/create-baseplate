import path from "node:path";
import spawn from "cross-spawn";
import { gameModel } from "../lib/game.ts";

const model = gameModel();
const here = path.relative(model.root, process.cwd()).split(path.sep).join("/") || ".";
const place = model.places.find(({ dir }) => dir === here);
const project = path.join(model.root, place?.codeProject ?? "default.project.json");
const run = spawn.sync("rojo", ["serve", project], { stdio: "inherit" });
process.exit(run.status ?? 1);

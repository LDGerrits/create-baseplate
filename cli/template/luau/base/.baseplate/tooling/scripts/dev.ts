import path from "node:path";
import spawn from "cross-spawn";
import { gameModel } from "../lib/game.ts";
import { announceUpdate } from "../lib/updates.ts";
import { forge } from "./studio-session.ts";

const model = gameModel();
await announceUpdate(model.root);
const here = path.relative(model.root, process.cwd()).split(path.sep).join("/") || ".";
const place = model.places.find(({ dir }) => dir === here);
const rojo = forge<{ config: { rojoAlias?: string } }>(["config"]).data?.config.rojoAlias ?? "rojo";
const project = path.join(model.root, place?.codeProject ?? "default.project.json");
const run = spawn.sync(rojo, ["serve", project], { stdio: "inherit" });
process.exit(run.status ?? 1);

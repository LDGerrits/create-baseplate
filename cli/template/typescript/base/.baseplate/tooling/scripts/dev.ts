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
const commands = [
	["forge", "start", "--no-open"],
	[rojo, "serve", path.join(model.root, place?.codeProject ?? "default.project.json")],
];
const children = commands.map(([command = "", ...args]) => spawn(command, args, { stdio: "inherit" }));

let code = 0;
let running = children.length;
for (const child of children) {
	child.on("exit", (status) => {
		if (status !== null && status !== 0) code = status;
		for (const other of children) other.kill();
		running -= 1;
		if (running === 0) process.exit(code);
	});
}

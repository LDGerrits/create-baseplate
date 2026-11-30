import path from "node:path";
import spawn from "cross-spawn";
import { gameModel } from "../hooks/game.ts";

// Compiles on save, and serves the place whose folder this runs in (each-place.ts starts it there):
// through Rogen, or, in a game whose project file is written by hand, through Rojo.
const model = gameModel();
const here = path.relative(model.root, process.cwd()).split(path.sep).join("/") || ".";
const place = model.places.find(({ dir }) => dir === here);
const commands = [
	["forge", "start", "--no-open"],
	model.generator === "rogen"
		? ["rogen", "serve"]
		: ["rojo", "serve", path.join(model.root, place?.codeProject ?? "default.project.json")],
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

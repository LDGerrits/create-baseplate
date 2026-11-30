import path from "node:path";
import spawn from "cross-spawn";
import { gameModel } from "../hooks/game.ts";

// Serves the place whose folder this runs in (each-place.ts starts it there): through Rogen, with the
// place's config where it sits outside the folder, or, in a game whose project file is written by
// hand, through Rojo.
const model = gameModel();
const here = path.relative(model.root, process.cwd()).split(path.sep).join("/") || ".";
const place = model.places.find(({ dir }) => dir === here);
const serve =
	model.generator === "rogen"
		? [
				"rogen",
				"serve",
				...(place?.rogenConfig !== undefined && path.posix.dirname(place.rogenConfig) !== place.dir
					? [path.join(model.root, place.rogenConfig)]
					: []),
			]
		: ["rojo", "serve", path.join(model.root, place?.codeProject ?? "default.project.json")];
const [command = "", ...args] = serve;
const run = spawn.sync(command, args, { stdio: "inherit" });
process.exit(run.status ?? 1);

// Writes the code's project file of each place with Rogen, where the game has Rogen configs: from
// the folder each sits in (the root, or a place's folder), so `rogen write` finds it. Run from a
// place's folder, as forge's compile hook does, it writes that place's alone. A game whose project
// file is written by hand has nothing to write here.
import path from "node:path";
import spawn from "cross-spawn";
import { gameModel } from "../hooks/game.ts";

const model = gameModel();
if (model.generator === "rogen") {
	const here = path.relative(model.root, process.cwd()).split(path.sep).join("/");
	const inside = model.places.find(({ dir }) => dir !== "." && (here === dir || here.startsWith(`${dir}/`)));
	const configs = (inside === undefined ? model.places : [inside]).flatMap(({ rogenConfig }) =>
		rogenConfig === undefined ? [] : [rogenConfig],
	);
	for (const folder of new Set(configs.map((config) => path.posix.dirname(config)))) {
		const run = spawn.sync("rogen", ["write", "--quiet"], { cwd: path.join(model.root, folder), encoding: "utf8" });
		if (run.status !== 0) {
			process.stdout.write(`${run.stdout ?? ""}${run.stderr ?? ""}${run.error?.message ?? ""}`);
			process.exit(run.status ?? 1);
		}
	}
}

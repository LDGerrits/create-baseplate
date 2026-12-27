// Prints where a source file is in the place: the folder the project file mounts it in, the instance
// it becomes and the side it runs on. A script that each player gets a copy of is named by that copy, since requiring
// the original loads a second module, whose state the game never sees: `node .baseplate/tooling/scripts/where.ts <file>...`.
import path from "node:path";
import { gameModel, gameRoot, mountOfFile } from "../lib/game.ts";
import { copied } from "../lib/trace.ts";

const root = gameRoot();
const model = gameModel(root);
let status = 0;
const files = process.argv.slice(2);
if (files.length === 0 || files.includes("--help") || files.includes("-h")) {
	console.log("mise run where <file>...    where each source file lands in the game, and the side it runs on");
	process.exit(files.length === 0 ? 1 : 0);
}
for (const given of files) {
	const file = path.relative(root, path.resolve(given)).split(path.sep).join("/");
	const found = mountOfFile(model.mounts, file);
	if (found === undefined) {
		console.log(
			`${file}: no folder the project file mounts holds it${model.codeProject ? ` (${model.codeProject})` : ""}`,
		);
		status = 1;
		continue;
	}
	const instance = found.instance.join(".");
	const copy = copied(instance);
	const original = copy === undefined ? "" : `each player's copy of ${instance}, `;
	console.log(
		`${file}: ${copy ?? instance} (${found.mount.side}, ${original}mounted from ${found.mount.path} on ${found.mount.instance.join(".")})`,
	);
}
process.exit(status);

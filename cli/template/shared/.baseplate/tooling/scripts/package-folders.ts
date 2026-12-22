// Makes the folders Rojo stops without: Git keeps no empty folder, and Wally makes none for a realm without
// packages. It runs after generate:before, so a generator doesn't find a deleted folder back.
import fs from "node:fs";
import path from "node:path";
import { gameModel, pathsIn } from "../lib/game.ts";

const INSTALLED = ["node_modules", "Packages", "ServerPackages", "DevPackages", "include"];
const UNCHECKED = `${JSON.stringify({ languageMode: "nocheck", lint: { "*": false } })}\n`;

const model = gameModel();

const mounted = model.places.flatMap(({ codeProject }) => {
	if (codeProject === undefined) return [];
	const { tree } = JSON.parse(fs.readFileSync(path.join(model.root, codeProject), "utf8")) as { tree?: unknown };
	return pathsIn(tree).map((mount) => ({ ...mount, path: path.join(path.dirname(codeProject), mount.path) }));
});
// The compiler removes an output folder that has no source folder, so a mount's source is made too.
for (const mount of [...mounted, ...model.mounts]) {
	const isFile = path.extname(mount.path) !== "";
	if (mount.optional || isFile || mount.path.split(/[\\/]/)[0] === "node_modules") continue;
	fs.mkdirSync(path.join(model.root, mount.path), { recursive: true });
}

for (const folder of [...INSTALLED, ".baseplate/tooling/node_modules"]) {
	const dir = path.join(model.root, folder);
	const config = path.join(dir, ".luaurc");
	if (fs.existsSync(dir) && !fs.existsSync(config)) fs.writeFileSync(config, UNCHECKED);
}

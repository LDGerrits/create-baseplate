import fs from "node:fs";
import path from "node:path";
import { gameRoot, pathsIn } from "../lib/game.ts";

const INSTALLED = ["node_modules", "Packages", "ServerPackages", "DevPackages", "include"];
const MOUNTED = new Set(["src", "out", "include", "Packages", "ServerPackages", "DevPackages"]);
const SIDES = new Set(["server", "client", "shared"]);
const UNCHECKED = `${JSON.stringify({ languageMode: "nocheck", lint: { "*": false } })}\n`;

const root = gameRoot();

const projectsIn = (dir: string) =>
	fs
		.readdirSync(path.join(root, dir))
		.filter((name) => /\.(rogen|project)\.json$/.test(name))
		.map((name) => path.join(dir, name));

const places = fs.existsSync(path.join(root, "projects"))
	? fs.readdirSync(path.join(root, "projects")).map((name) => path.join("projects", name))
	: [];

for (const file of [".", ...places]
	.filter((dir) => fs.statSync(path.join(root, dir)).isDirectory())
	.flatMap(projectsIn)) {
	const { tree } = JSON.parse(fs.readFileSync(path.join(root, file), "utf8")) as { tree?: unknown };
	for (const mount of pathsIn(tree)) {
		const target = path.join(root, path.dirname(file), mount.path);
		const inside = path.relative(root, target).split(path.sep);
		if (inside.some((part) => MOUNTED.has(part)) && path.extname(target) === "") {
			fs.mkdirSync(target, { recursive: true });
			const [top, side, ...below] = inside;
			// The compiler removes an output folder that has no source folder.
			if (top === "out" && below.length === 0 && SIDES.has(side ?? "")) {
				fs.mkdirSync(path.join(root, "src", side as string), { recursive: true });
			}
		}
	}
}

for (const folder of [...INSTALLED, ".baseplate/tooling/node_modules"]) {
	const dir = path.join(root, folder);
	const config = path.join(dir, ".luaurc");
	if (fs.existsSync(dir) && !fs.existsSync(config)) fs.writeFileSync(config, UNCHECKED);
}

// Also writes test.project.json, the same game with loadstring() on, for jest-roblox: Jest needs
// it, and a live game shouldn't have it, so only the place the engine tests upload gets it.
import fs from "node:fs";
import path from "node:path";
import {
	combineWorlds,
	mapPaths,
	mergeTrees,
	type ProjectNode,
	sharedWorldProject,
	testProjectOf,
	writeIfChanged,
} from "./rojo-project.ts";

const code = JSON.parse(fs.readFileSync("default.project.json", "utf8"));

// The world is the place's world/, and in a multi-place game the shared world's too: world.project.json
// holds both as one project, for forge to open Studio on and sync back to (rbx-forge.config.ts).
const sharedFile = sharedWorldProject(process.cwd());
const shared =
	sharedFile !== undefined && fs.existsSync(sharedFile) ? JSON.parse(fs.readFileSync(sharedFile, "utf8")) : undefined;
let world: ProjectNode;
try {
	world = combineWorlds(shared, JSON.parse(fs.readFileSync("world/default.project.json", "utf8")), "../common/world");
} catch (error) {
	console.error(`game-project: ${(error as Error).message}`);
	process.exit(1);
}
if (shared !== undefined) writeIfChanged("world.project.json", `${JSON.stringify(world, undefined, "\t")}\n`);

const tree: ProjectNode = { ...code.tree };
try {
	for (const [service, node] of Object.entries(world.tree as Record<string, ProjectNode>)) {
		if (service.startsWith("$")) continue;
		tree[service] = service in tree ? mergeTrees(tree[service] as ProjectNode, node, service) : node;
	}
} catch (error) {
	console.error(`game-project: ${(error as Error).message}`);
	process.exit(1);
}

const game = { ...code, name: "game", tree };
writeIfChanged("game.project.json", `${JSON.stringify(game, undefined, "\t")}\n`);

const test = testProjectOf(game);
writeIfChanged("test.project.json", `${JSON.stringify(test, undefined, "\t")}\n`);

// In a multi-place game this runs in projects/<place>/. jest-roblox matches its compiled folders
// against the project's $path strings as written, which here start with ../../, so it also gets a
// copy at the repo root with paths from there: test.<place>.project.json.
const placesDir = path.dirname(process.cwd());
if (path.basename(placesDir) === "projects") {
	const place = path.basename(process.cwd());
	writeIfChanged(
		path.join(placesDir, "..", `test.${place}.project.json`),
		`${JSON.stringify(
			mapPaths(test, (p) => path.posix.normalize(path.posix.join("projects", place, p))),
			undefined,
			"\t",
		)}\n`,
	);
}

// Also writes test.project.json, the same game with loadstring() on, for jest-roblox: Jest needs
// it, and a live game shouldn't have it, so only the place the engine tests upload gets it.
import fs from "node:fs";
import path from "node:path";
import { gameSettings, generatedProjects, placesOf } from "../hooks/game.ts";
import {
	combineWorlds,
	mapPaths,
	mergeTrees,
	type ProjectNode,
	sharedWorldProject,
	testProjectOf,
	writeIfChanged,
} from "./rojo-project.ts";

// The project's code, from the file the model finds (an adopted project may name it anything), and
// the files written beside it, which never take the name of a file the project has.
const names = generatedProjects(gameSettings().adopted);
const code = JSON.parse(fs.readFileSync(placesOf(process.cwd())[0]?.codeProject ?? "default.project.json", "utf8"));

// A game whose world is in files (managed: full) has it merged in: the place's world/, and in a
// multi-place game the shared world's too, as world.project.json, which forge opens Studio on and
// syncs back to (rbx-forge.config.ts). Otherwise Studio keeps the world and the game is the code alone.
let tree = code.tree as ProjectNode;
if (gameSettings().managed === "full") {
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

	tree = { ...code.tree };
	try {
		for (const [service, node] of Object.entries(world.tree as Record<string, ProjectNode>)) {
			if (service.startsWith("$")) continue;
			tree[service] = service in tree ? mergeTrees(tree[service] as ProjectNode, node, service) : node;
		}
	} catch (error) {
		console.error(`game-project: ${(error as Error).message}`);
		process.exit(1);
	}
}

const game = { ...code, name: "game", tree };
writeIfChanged(names.game, `${JSON.stringify(game, undefined, "\t")}\n`);

const test = testProjectOf(game);
writeIfChanged(names.test, `${JSON.stringify(test, undefined, "\t")}\n`);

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

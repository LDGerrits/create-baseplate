// With --test, also writes test.project.json, the same game with loadstring() on, for jest-roblox: Jest needs
// it, and a live game shouldn't have it, so only the place the engine tests upload gets it.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { gameProjectOf, gameRoot, gameSettings, generatedProjects, placesOf } from "../lib/game.ts";
import {
	combineWorlds,
	mapPaths,
	mergeServices,
	type ProjectNode,
	sharedWorldProject,
	testProjectOf,
	writeIfChanged,
} from "../lib/rojo-project.ts";

// It runs in the place's folder: the game's root, or projects/<place> in a multi-place game.
const root = gameRoot();
const dir = path.relative(root, process.cwd()).replaceAll("\\", "/") || ".";
const settings = gameSettings(root);
// The project's code, from the file the model finds (an adopted project may name it anything), with
// its paths from the place's folder.
const codeProject = placesOf(root).find((place) => place.dir === dir)?.codeProject ?? "default.project.json";
const from = path.posix.dirname(codeProject);
const raw = JSON.parse(fs.readFileSync(path.join(root, codeProject), "utf8"));
const code = from === dir ? raw : mapPaths(raw, (p) => path.posix.relative(dir, path.posix.join(from, p)) || ".");
// The files written beside it never take the name of a file the project has (an adopted project's own
// may be called game.project.json).
const names = generatedProjects(settings.adopted);

// A game whose world is in files (managed: full) has it merged in: the place's world/, and in a
// multi-place game the shared world's too, as world.project.json, which forge opens Studio on and
// syncs back to (rbx-forge.config.ts). Otherwise Studio keeps the world and the game is the code alone.
let tree = code.tree as ProjectNode;
if (settings.managed === "full") {
	const sharedFile = sharedWorldProject(process.cwd());
	const shared = fs.existsSync(sharedFile) ? JSON.parse(fs.readFileSync(sharedFile, "utf8")) : undefined;
	try {
		const world = combineWorlds(
			shared,
			JSON.parse(fs.readFileSync("world/default.project.json", "utf8")),
			"../common/world",
		);
		if (shared !== undefined) writeIfChanged("world.project.json", `${JSON.stringify(world, undefined, "\t")}\n`);
		tree = mergeServices(tree, world.tree as ProjectNode);
	} catch (error) {
		console.error(`game-project: ${(error as Error).message}`);
		process.exit(1);
	}
}

const game = { ...code, name: "game", tree };
const gameProject = gameProjectOf(root, dir);
if (gameProject === names.game) writeIfChanged(names.game, `${JSON.stringify(game, undefined, "\t")}\n`);

if (process.argv.includes("--test")) {
	const test = testProjectOf(game);
	writeIfChanged(names.test, `${JSON.stringify(test, undefined, "\t")}\n`);

	// jest-roblox matches its folders against the project's $path strings as written, which in a place
	// of a multi-place game start with ../../, so it also gets a copy at the repo root with paths from
	// there: test.<place>.project.json.
	if (dir !== ".") {
		writeIfChanged(
			path.join(root, `test.${path.posix.basename(dir)}.project.json`),
			`${JSON.stringify(
				mapPaths(test, (p) => path.posix.normalize(path.posix.join(dir, p))),
				undefined,
				"\t",
			)}\n`,
		);
	}
}

// luau-lsp types a Luau game from sourcemap.json (a roblox-ts game's comes from luau-sourcemap.ts).
if (settings.compiler === "none") {
	const sourcemap = spawnSync("rojo", ["sourcemap", gameProject, "--include-non-scripts"], {
		encoding: "utf8",
		maxBuffer: 256 * 1024 * 1024,
	});
	if (sourcemap.status !== 0) {
		console.error(`rojo sourcemap: ${sourcemap.error?.message ?? sourcemap.stderr.trim()}`);
		process.exit(1);
	}
	writeIfChanged("sourcemap.json", sourcemap.stdout);
}

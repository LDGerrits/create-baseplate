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

const root = gameRoot();
const dir = path.relative(root, process.cwd()).replaceAll("\\", "/") || ".";
const settings = gameSettings(root);
const codeProject = placesOf(root).find((place) => place.dir === dir)?.codeProject ?? "default.project.json";
const from = path.posix.dirname(codeProject);
const raw = JSON.parse(fs.readFileSync(path.join(root, codeProject), "utf8"));
const code = from === dir ? raw : mapPaths(raw, (p) => path.posix.relative(dir, path.posix.join(from, p)) || ".");
const names = generatedProjects(settings.adopted);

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

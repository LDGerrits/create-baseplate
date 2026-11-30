import type { ForgeConfig } from "rbx-forge";
import { gameModel } from "./.baseplate/tooling/hooks/game.ts";
import { worldPlace } from "./.baseplate/tooling/scripts/world-place.ts";

const world = worldPlace();

// Type only: rbx-forge is installed in .baseplate/tooling/node_modules, which this file cannot import from at run time.
export default {
	projectType: "rbxts",
	rbxts: { command: "sloptor", args: ["build", "--json"], project: "tsconfig.json" },
	// Rogen wraps Rojo, where the game has Rogen configs.
	rojoAlias: gameModel().generator === "rogen" ? "rogen" : "rojo",
	rojoProjectPath: "default.project.json",
	buildOutputPath: "build/code.rbxl",
	// Save through forge's Studio plugin, without showing Studio's File menu or taking keyboard focus.
	studio: { saveMethod: "capture" },
	open: { projectPath: "world/default.project.json", buildOutputPath: world },
	// runOnStart writes each save in Studio back into world/. .baseplate/tooling/scripts/world-session.ts keeps that from
	// losing or reverting work: before a rebuild of the place it syncs back what Studio saved
	// and nothing synced, and when world/ changed since the place was built (a pull, a branch switch) it
	// merges Studio's edits into it, and puts the merge back after forge's own syncback wrote over it.
	// It refuses a syncback when the place holds content no project file maps.
	syncback: { inputPath: world, projectPath: "world/default.project.json", runOnStart: true },
	hooks: {
		compile: {
			post: [
				"node .baseplate/tooling/scripts/generate.ts",
				"node .baseplate/tooling/scripts/game-project.ts",
				"node .baseplate/tooling/scripts/world-types.ts",
			],
		},
		open: { pre: ["node .baseplate/tooling/scripts/world-session.ts open"] },
		build: { post: ["node .baseplate/tooling/scripts/world-session.ts built"] },
		syncback: {
			pre: ["node .baseplate/tooling/scripts/world-session.ts before-syncback"],
			post: [
				"node .baseplate/tooling/scripts/world-session.ts after-syncback",
				"node .baseplate/tooling/scripts/world-tidy.ts",
				"biome check --write world",
				"node .baseplate/tooling/scripts/game-project.ts",
				"node .baseplate/tooling/scripts/world-types.ts",
				"node .baseplate/tooling/scripts/world-session.ts synced",
			],
		},
	},
} satisfies ForgeConfig;

import type { ForgeConfig } from "rbx-forge";
import { gameModel } from "./.baseplate/tooling/lib/game.ts";
import { worldPlace } from "./.baseplate/tooling/scripts/world-place.ts";

const world = worldPlace();

export default {
	projectType: "luau",
	rojoAlias: gameModel().generator === "rogen" ? "rogen" : "rojo",
	rojoProjectPath: "default.project.json",
	buildOutputPath: "build/code.rbxl",
	studio: { saveMethod: "capture" },
	open: { projectPath: "world/default.project.json", buildOutputPath: world },
	syncback: { inputPath: world, projectPath: "world/default.project.json", runOnStart: true },
	hooks: {
		open: { pre: ["node .baseplate/tooling/scripts/world-session.ts open"] },
		build: { post: ["node .baseplate/tooling/scripts/world-session.ts built"] },
		syncback: {
			pre: ["node .baseplate/tooling/scripts/world-session.ts before-syncback"],
			post: [
				"node .baseplate/tooling/scripts/world-session.ts after-syncback",
				"node .baseplate/tooling/scripts/world-tidy.ts",
				"biome check --write world",
				"node .baseplate/tooling/scripts/game-project.ts",
				"node .baseplate/tooling/scripts/world-session.ts synced",
			],
		},
	},
} satisfies ForgeConfig;

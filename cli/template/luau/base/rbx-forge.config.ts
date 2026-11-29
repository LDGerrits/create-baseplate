import { defineConfig } from "rbx-forge";

export default defineConfig({
	projectType: "luau",
	rojoAlias: "rogen",
	rojoProjectPath: "default.project.json",
	buildOutputPath: "build/code.rbxl",
	studio: { saveMethod: "capture" },
	open: { projectPath: "world/default.project.json", buildOutputPath: "build/world.rbxl" },
	// runOnStart writes each save in Studio back into world/. scripts/world-session.ts keeps that from
	// losing or reverting work: before a rebuild of build/world.rbxl it syncs back what Studio saved
	// and nothing synced, and when world/ changed since the place was built (a pull, a branch switch) it
	// merges Studio's edits into it, and puts the merge back after forge's own syncback wrote over it.
	// It refuses a syncback when the place holds content no project file maps.
	syncback: { inputPath: "build/world.rbxl", projectPath: "world/default.project.json", runOnStart: true },
	hooks: {
		open: { pre: ["node scripts/world-session.ts open"] },
		build: { post: ["node scripts/world-session.ts built"] },
		syncback: {
			pre: ["node scripts/world-session.ts before-syncback"],
			post: [
				"node scripts/world-session.ts after-syncback",
				"biome check --write world",
				"node scripts/game-project.ts",
				"rojo sourcemap game.project.json --include-non-scripts --output sourcemap.json",
				"node scripts/world-session.ts synced",
			],
		},
	},
});

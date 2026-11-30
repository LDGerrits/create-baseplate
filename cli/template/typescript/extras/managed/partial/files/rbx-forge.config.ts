import type { ForgeConfig } from "rbx-forge";
import { gameModel } from "./.baseplate/tooling/hooks/game.ts";

// Type only: rbx-forge is installed in .baseplate/tooling/node_modules, which this file cannot import from at run time.
export default {
	projectType: "rbxts",
	// A roblox-ts project that has its own compiler keeps it; the starter and the empty project use Sloptor.
	rbxts:
		gameModel().compiler === "rbxtsc"
			? { command: "rbxtsc", args: [], project: "tsconfig.json" }
			: { command: "sloptor", args: ["build", "--json"], project: "tsconfig.json" },
	// Rogen wraps Rojo, where the game has Rogen configs.
	rojoAlias: gameModel().generator === "rogen" ? "rogen" : "rojo",
	rojoProjectPath: "default.project.json",
	buildOutputPath: "build/code.rbxl",
	hooks: {
		compile: {
			post: ["node .baseplate/tooling/scripts/generate.ts", "node .baseplate/tooling/scripts/game-project.ts"],
		},
	},
} satisfies ForgeConfig;

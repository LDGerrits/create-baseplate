import { defineConfig } from "rbx-forge";
import { gameModel } from "./.baseplate/tooling/hooks/game.ts";

export default defineConfig({
	projectType: "rbxts",
	rbxts: { command: "sloptor", args: ["build", "--json"], project: "tsconfig.json" },
	// Rogen wraps Rojo, where the game has Rogen configs.
	rojoAlias: gameModel().generator === "rogen" ? "rogen" : "rojo",
	rojoProjectPath: "default.project.json",
	buildOutputPath: "build/code.rbxl",
	hooks: {
		compile: {
			post: ["node .baseplate/tooling/scripts/generate.ts", "node .baseplate/tooling/scripts/game-project.ts"],
		},
	},
});

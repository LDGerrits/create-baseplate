import type { ForgeConfig } from "rbx-forge";
import { gameModel } from "./.baseplate/tooling/lib/game.ts";

export default {
	projectType: "rbxts",
	rbxts:
		gameModel().compiler === "rbxtsc"
			? { command: "rbxtsc", args: [], project: "tsconfig.json" }
			: { command: "sloptor", args: ["build", "--json"], project: "tsconfig.json" },
	rojoAlias: gameModel().generator === "rogen" ? "rogen" : "rojo",
	rojoProjectPath: "default.project.json",
	buildOutputPath: "build/code.rbxl",
	hooks: {
		compile: {
			post: ["node .baseplate/tooling/scripts/generate.ts", "node .baseplate/tooling/scripts/game-project.ts"],
		},
	},
} satisfies ForgeConfig;

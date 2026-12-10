import type { ForgeConfig } from "rbx-forge";
import { gameModel } from "./.baseplate/tooling/lib/game.ts";

export default {
	projectType: "rbxts",
	rbxts:
		gameModel().compiler === "rbxtsc"
			? { command: "rbxtsc", args: [], project: "tsconfig.json" }
			: { command: "sloptor", args: ["build", "--json"], project: "tsconfig.json" },
	rojoAlias: "rojo",
	rojoProjectPath: "default.project.json",
	buildOutputPath: "build/code.rbxl",
	hooks: {
		compile: {
			post: ["node .baseplate/tooling/scripts/game-project.ts"],
		},
	},
} satisfies ForgeConfig;

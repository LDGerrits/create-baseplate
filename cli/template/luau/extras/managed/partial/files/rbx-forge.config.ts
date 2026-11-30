import type { ForgeConfig } from "rbx-forge";
import { gameModel } from "./.baseplate/tooling/hooks/game.ts";

// Type only: rbx-forge is installed in .baseplate/tooling/node_modules, which this file cannot import from at run time.
export default {
	projectType: "luau",
	// Rogen wraps Rojo, where the game has Rogen configs.
	rojoAlias: gameModel().generator === "rogen" ? "rogen" : "rojo",
	rojoProjectPath: "default.project.json",
	buildOutputPath: "build/code.rbxl",
} satisfies ForgeConfig;

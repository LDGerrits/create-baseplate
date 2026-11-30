import { defineConfig } from "rbx-forge";
import { gameModel } from "./.baseplate/tooling/hooks/game.ts";

export default defineConfig({
	projectType: "luau",
	// Rogen wraps Rojo, where the game has Rogen configs.
	rojoAlias: gameModel().generator === "rogen" ? "rogen" : "rojo",
	rojoProjectPath: "default.project.json",
	buildOutputPath: "build/code.rbxl",
});

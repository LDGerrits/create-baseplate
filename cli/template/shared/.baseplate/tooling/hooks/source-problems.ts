import { type GameModel, gameModel, mappedIn } from "../lib/game.ts";
import { placementErrors } from "../lib/side-folders.ts";
import { spawn, spawnSync } from "../lib/spawn.ts";

/** The lines of the source rules' output that are about one of these files (`file: message`, `file:line message`). */
export function sourceProblems(output: string, files: readonly string[]): string[] {
	if (files.length === 0) return [];
	return output
		.split(/\r?\n/)
		.filter((line) => files.some((file) => line.startsWith(`${file}:`)))
		.map((line) => line.trim());
}

/** The source rules (`scripts/check-sources.ts`, the check's own step) run over the game, narrowed to these written files. */
export async function writtenSourceProblems(root: string, files: readonly string[]): Promise<string[]> {
	if (files.length === 0) return [];
	return new Promise((resolve) => {
		const rules = spawn(process.execPath, [".baseplate/tooling/scripts/check-sources.ts"], {
			cwd: root,
			stdio: ["ignore", "ignore", "pipe"],
		});
		let said = "";
		rules.stderr.setEncoding("utf8").on("data", (chunk: string) => {
			said += chunk;
		});
		rules.on("error", () => resolve([]));
		rules.on("close", () => resolve(sourceProblems(said, files)));
	});
}

/**
 * The game, with its project file written again first when that doesn't place these files: a game's own
 * generator mounts a new folder only then.
 */
export function modelWith(root: string, files: readonly string[]): GameModel {
	const model = gameModel(root);
	const sources = files.filter(
		(file) => /(?<!\.d)\.(luau?|tsx?)$/.test(file) && model.roots.some((folder) => file.startsWith(`${folder}/`)),
	);
	if (placementErrors(sources, model.mounts, mappedIn(model)).length === 0) return model;
	spawnSync("mise", ["run", "--quiet", "--skip-deps", "generate"], {
		cwd: root,
		stdio: "ignore",
	});
	return gameModel(root);
}

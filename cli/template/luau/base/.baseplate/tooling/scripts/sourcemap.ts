// Writes the sourcemap.json at the root that editors type from: every place's, merged, as luau-lsp
// reads one, so a file of any place types where that place puts it. A multi-place game's
// .vscode/settings.json runs it (generatorCommand); the check writes each place's own.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { gameRoot, gameSettings, generatedProjects, placesOf } from "../lib/game.ts";
import { mergeSourcemaps, type SourcemapNode } from "../lib/sourcemap.ts";

const root = gameRoot();
const maps: SourcemapNode[] = [];
for (const place of placesOf(root)) {
	const project = path.join(root, place.dir, generatedProjects(gameSettings(root).adopted).game);
	if (!fs.existsSync(project)) {
		console.error(`${path.relative(root, project)} is missing: run \`mise run generate\`.`);
		process.exit(1);
	}
	maps.push(
		JSON.parse(
			execFileSync("rojo", ["sourcemap", project, "--include-non-scripts", "--absolute"], {
				encoding: "utf8",
				maxBuffer: 256 * 1024 * 1024,
				shell: process.platform === "win32",
			}),
		) as SourcemapNode,
	);
}
const json = JSON.stringify(mergeSourcemaps(maps) ?? {});
const output = path.join(root, "sourcemap.json");
if (!fs.existsSync(output) || fs.readFileSync(output, "utf8") !== json) fs.writeFileSync(output, json);

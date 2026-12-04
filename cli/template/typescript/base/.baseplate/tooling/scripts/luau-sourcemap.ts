// Writes sourcemap.json for luau-lsp: every instance of a place (its game.project.json, the code and
// the world), with each hand-written Luau module at its source in src/ instead of at the copy Sloptor
// puts in out/, so luau-lsp types `script` there and resolves `require(script.Parent.Module)`.
// Compiled TypeScript stays at its Luau in out/.
//
// Usage: node .baseplate/tooling/scripts/luau-sourcemap.ts [place folder]
// Without a folder it writes the root's sourcemap.json, which editors type from (generatorCommand in
// .vscode/settings.json): every place's, merged, as luau-lsp reads one. The check's luau-lsp step writes
// each place's own.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { gameProjectOf, gameRoot, placesOf, tsOption } from "../lib/game.ts";
import { mergeSourcemaps, type SourcemapNode } from "../lib/sourcemap.ts";

export type { SourcemapNode };

/** Points each file under `outDir` that has a Luau source under `rootDir` at that source. */
export function toSources(node: SourcemapNode, outDir: string, rootDir: string): SourcemapNode {
	const filePaths = node.filePaths?.map((file) => {
		const relative = path.relative(outDir, file);
		if (relative.startsWith("..") || path.isAbsolute(relative) || !/\.luau?$/.test(file)) return file;
		const source = path.join(rootDir, relative);
		return fs.existsSync(source) ? source : file;
	});
	return {
		...node,
		...(filePaths === undefined ? {} : { filePaths }),
		...(node.children === undefined
			? {}
			: { children: node.children.map((child) => toSources(child, outDir, rootDir)) }),
	};
}

/** The places of the game, as folders: the root, or each folder in projects/ with its project file or Rogen config. */
export function placeDirs(root: string): string[] {
	return placesOf(root).map((place) => path.join(root, place.dir));
}

/** The sourcemap of the place in `placeDir`, or a problem. */
export function sourcemapOf(placeDir: string): SourcemapNode | string {
	const root = gameRoot(placeDir);
	const project = path.join(placeDir, gameProjectOf(root, path.relative(root, placeDir).replaceAll("\\", "/") || "."));
	if (!fs.existsSync(project)) return `${path.relative(root, project)} is missing: run \`mise run generate\`.`;
	// A multi-place game's place compiles from tsconfig.<place>.json at the root.
	const tsconfig = placeDir === root ? "tsconfig.json" : `tsconfig.${path.basename(placeDir)}.json`;
	const option = (name: string, fallback: string) => path.resolve(root, tsOption(root, tsconfig, name, fallback));
	try {
		const sourcemap = JSON.parse(
			execFileSync("rojo", ["sourcemap", project, "--include-non-scripts", "--absolute"], {
				encoding: "utf8",
				maxBuffer: 256 * 1024 * 1024,
				stdio: ["ignore", "pipe", "pipe"],
				shell: process.platform === "win32",
			}),
		) as SourcemapNode;
		return toSources(sourcemap, option("outDir", "out"), option("rootDir", "src"));
	} catch (error) {
		return `rojo sourcemap: ${(error as { stderr?: string }).stderr?.trim() || (error as Error).message}`;
	}
}

/** Writes the sourcemap of the places in `placeDirs`, merged, to `output`; returns a problem, if any. */
export function writeSourcemap(placeDirs: string | string[], output: string): string | undefined {
	const maps: SourcemapNode[] = [];
	for (const dir of typeof placeDirs === "string" ? [placeDirs] : placeDirs) {
		const map = sourcemapOf(dir);
		if (typeof map === "string") return map;
		maps.push(map);
	}
	const json = JSON.stringify(mergeSourcemaps(maps) ?? {});
	if (!fs.existsSync(output) || fs.readFileSync(output, "utf8") !== json) fs.writeFileSync(output, json);
	return undefined;
}

if (import.meta.main) {
	const given = process.argv[2];
	const root = gameRoot();
	const problem =
		given === undefined
			? writeSourcemap(placeDirs(root), path.join(root, "sourcemap.json"))
			: writeSourcemap(path.resolve(given), path.join(path.resolve(given), "sourcemap.json"));
	if (problem !== undefined) {
		console.error(problem);
		process.exit(1);
	}
}

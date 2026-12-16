// Writes the sourcemap.json that editors type the game's Luau from: every place's, merged, as luau-lsp
// reads one, so a file of any place types where that place puts it. In roblox-ts a hand-written Luau
// module is mapped to its source in src/, not its copy in out/. With a place's folder, writes that
// place's own.
import fs from "node:fs";
import path from "node:path";
// cross-spawn finds rojo on Windows without a shell, which would split paths with spaces.
import spawn from "cross-spawn";
import { gameProjectOf, gameRoot, languageOf, placesOf, tsOption } from "../lib/game.ts";
import { mergeSourcemaps, type SourcemapNode } from "../lib/sourcemap.ts";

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

export function placeDirs(root: string): string[] {
	return placesOf(root).map((place) => path.join(root, place.dir));
}

function sourcemapOf(placeDir: string): SourcemapNode | string {
	const root = gameRoot(placeDir);
	const place = path.relative(root, placeDir).replaceAll("\\", "/") || ".";
	const project = path.join(placeDir, gameProjectOf(root, place));
	if (!fs.existsSync(project)) return `${path.relative(root, project)} is missing: run \`mise run generate\`.`;
	const run = spawn.sync("rojo", ["sourcemap", project, "--include-non-scripts", "--absolute"], {
		encoding: "utf8",
		maxBuffer: 256 * 1024 * 1024,
		stdio: ["ignore", "pipe", "pipe"],
	});
	if (run.status !== 0) return `rojo sourcemap: ${run.stderr?.trim() || run.error?.message || `exit ${run.status}`}`;
	const sourcemap = JSON.parse(run.stdout) as SourcemapNode;
	if (languageOf(root) !== "typescript") return sourcemap;
	const tsconfig = placeDir === root ? "tsconfig.json" : `tsconfig.${path.basename(placeDir)}.json`;
	const option = (name: string, fallback: string) => path.resolve(root, tsOption(root, tsconfig, name, fallback));
	return toSources(sourcemap, option("outDir", "out"), option("rootDir", "src"));
}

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

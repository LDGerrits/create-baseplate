import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { gameProjectOf, gameRoot, placesOf, tsOption } from "../lib/game.ts";
import { mergeSourcemaps, type SourcemapNode } from "../lib/sourcemap.ts";

export type { SourcemapNode };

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

export function sourcemapOf(placeDir: string): SourcemapNode | string {
	const root = gameRoot(placeDir);
	const project = path.join(placeDir, gameProjectOf(root, path.relative(root, placeDir).replaceAll("\\", "/") || "."));
	if (!fs.existsSync(project)) return `${path.relative(root, project)} is missing: run \`mise run generate\`.`;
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

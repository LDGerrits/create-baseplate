// Writes sourcemap.json for luau-lsp: every instance of a place (its game.project.json, the code and
// the world), with each hand-written Luau module at its source in src/ instead of at the copy Sloptor
// puts in out/, so luau-lsp types `script` there and resolves `require(script.Parent.Module)`.
// Compiled TypeScript stays at its Luau in out/.
//
// Usage: node .baseplate/tooling/scripts/luau-sourcemap.ts [place folder]
// Without a folder it writes the root's sourcemap.json, which editors type from (generatorCommand in
// .vscode/settings.json): the game's, or in a multi-place game the first place's, as editors type one
// place at a time. The check's luau-lsp step writes each place's own.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { gameRoot } from "../hooks/game.ts";

export interface SourcemapNode {
	name: string;
	className: string;
	filePaths?: string[];
	children?: SourcemapNode[];
}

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

/** The places of the game, as folders: the root, or each folder in projects/ with its project file. */
export function placeDirs(root: string): string[] {
	const projects = path.join(root, "projects");
	if (!fs.existsSync(projects)) return [root];
	return fs
		.readdirSync(projects)
		.sort()
		.map((name) => path.join(projects, name))
		.filter((dir) => fs.existsSync(path.join(dir, "default.rogen.json")));
}

/** Writes the sourcemap of the place in `placeDir` to `output`; returns a problem, if any. */
export function writeSourcemap(placeDir: string, output: string): string | undefined {
	const root = gameRoot(placeDir);
	const project = path.join(placeDir, "game.project.json");
	if (!fs.existsSync(project)) return `${path.relative(root, project)} is missing: run \`mise run generate\`.`;
	// A multi-place game's place compiles from tsconfig.<place>.json at the root.
	const tsconfig = path.join(root, placeDir === root ? "tsconfig.json" : `tsconfig.${path.basename(placeDir)}.json`);
	const text = fs.readFileSync(tsconfig, "utf8");
	const option = (name: string, fallback: string) =>
		path.resolve(root, new RegExp(`"${name}":\\s*"([^"]+)"`).exec(text)?.[1] ?? fallback);
	let sourcemap: SourcemapNode;
	try {
		sourcemap = JSON.parse(
			execFileSync("rojo", ["sourcemap", project, "--include-non-scripts", "--absolute"], {
				encoding: "utf8",
				maxBuffer: 256 * 1024 * 1024,
				stdio: ["ignore", "pipe", "pipe"],
				shell: process.platform === "win32",
			}),
		) as SourcemapNode;
	} catch (error) {
		return `rojo sourcemap: ${(error as { stderr?: string }).stderr?.trim() || (error as Error).message}`;
	}
	const json = JSON.stringify(toSources(sourcemap, option("outDir", "out"), option("rootDir", "src")));
	if (!fs.existsSync(output) || fs.readFileSync(output, "utf8") !== json) fs.writeFileSync(output, json);
	return undefined;
}

if (import.meta.main) {
	const given = process.argv[2];
	const root = gameRoot();
	const placeDir = given === undefined ? placeDirs(root)[0] : path.resolve(given);
	const problem =
		placeDir === undefined
			? "This game has no place."
			: writeSourcemap(placeDir, path.join(given === undefined ? root : placeDir, "sourcemap.json"));
	if (problem !== undefined) {
		console.error(problem);
		process.exit(1);
	}
}

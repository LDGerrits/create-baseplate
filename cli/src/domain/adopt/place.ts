import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Turning a place saved from Studio into a Rojo project, partially managed: Rojo's syncback writes
 * the services that hold code into `src/`, a project file maps them, and Studio keeps the rest of
 * the place (the world) as it was.
 */

/** Where code lives, which the project file maps: each service, or StarterPlayer's script folder. */
export const CODE_SERVICES = [
	"ServerScriptService",
	"ReplicatedStorage",
	"ReplicatedFirst",
	"StarterPlayer.StarterPlayerScripts",
	"StarterPlayer.StarterCharacterScripts",
] as const;

/** Runs a tool in the project's folder: its exit status and what it printed. */
export type Run = (args: string[]) => { status: number; output: string };

/** Lists every script in a place, by full name, one a line: run by Lune, which reads place files. */
export const LIST_SCRIPTS = `local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")
local game = roblox.deserializePlace(fs.readFile(process.args[1]))
for _, instance in game:GetDescendants() do
	if instance:IsA("LuaSourceContainer") then
		print(instance:GetFullName())
	end
end
`;

interface Node {
	$className?: string;
	$path?: string;
	[child: string]: unknown;
}

/** A project file's tree with each service at `src/<last name>`: `src/StarterPlayerScripts`. */
export function placeTree(services: readonly string[]): Node {
	const tree: Node = { $className: "DataModel" };
	for (const service of services) {
		const [top = "", child] = service.split(".");
		if (child === undefined) tree[top] = { $path: `src/${top}` };
		else {
			const parent = (tree[top] ?? { $className: top }) as Node;
			parent[child] = { $path: `src/${child}` };
			tree[top] = parent;
		}
	}
	return tree;
}

/**
 * The services a syncback error names as missing from the place: the one named, or, when it names
 * StarterPlayer, both of its script folders.
 */
export function missingServices(output: string, services: readonly string[]): string[] {
	const child = /The child '([^']+)' of Instance '[^']*' is present only in a project file/.exec(output)?.[1];
	return child === undefined ? [] : services.filter((service) => service.split(".").includes(child));
}

/** What to tell the user when syncback can't write the place, in place of Rojo's message where it's known. */
export function syncbackProblem(output: string): string {
	const duplicate = /The child '([^']+)' of '([^']+)' is duplicated/.exec(output);
	if (duplicate !== null) {
		return `${duplicate[2]} has more than one child named ${duplicate[1]}, and Rojo can't write those as files: give them different names in Studio, save the place, then run create-baseplate adopt again.`;
	}
	return `rojo syncback failed:\n${output.trim()}`;
}

/** The scripts outside the services the project maps, from Lune's list of every script in the place. */
export function outsideScripts(listed: string, services: readonly string[]): string[] {
	return listed
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((name) => name !== "" && !services.some((service) => name.startsWith(`${service}.`)))
		.sort();
}

interface SourcemapNode {
	name: string;
	className: string;
	filePaths?: string[];
	children?: SourcemapNode[];
}

/** Rojo's sourcemap: `null` when the project holds no scripts at all. */
function parseSourcemap(output: string): SourcemapNode | null {
	try {
		return JSON.parse(output) as SourcemapNode | null;
	} catch {
		return null;
	}
}

/**
 * The scripts in a sourcemap that aren't Luau files of their own: syncback keeps a model whose
 * children share a name as one binary .rbxm, scripts and all.
 */
export function scriptsInModels(sourcemap: SourcemapNode | null): string[] {
	const found: string[] = [];
	const walk = (node: SourcemapNode, at: string) => {
		const own = (node.filePaths ?? []).some((file) => /\.luau?$/.test(file));
		if (/^(Script|LocalScript|ModuleScript)$/.test(node.className) && !own) found.push(at);
		for (const child of node.children ?? []) walk(child, `${at}.${child.name}`);
	};
	for (const child of sourcemap?.children ?? []) walk(child, child.name);
	return found.sort();
}

export interface Extracted {
	/** The code services the place had anything in, which the project file maps. */
	services: string[];
	/** Scripts that stay in Studio, outside those services; undefined when they couldn't be listed. */
	outside: string[] | undefined;
	/** Scripts in the mapped services that syncback kept inside a binary model, not as files. */
	inModels: string[];
}

const isEmpty = (dir: string) => !fs.existsSync(dir) || fs.readdirSync(dir).length === 0;

/** Puts a .gitkeep in each empty folder under `dir`, which git would otherwise drop and Rojo then miss. */
function keepEmptyFolders(dir: string) {
	const entries = fs.readdirSync(dir, { withFileTypes: true });
	if (entries.length === 0) fs.writeFileSync(path.join(dir, ".gitkeep"), "");
	for (const entry of entries) if (entry.isDirectory()) keepEmptyFolders(path.join(dir, entry.name));
}

/**
 * Writes `place`'s code services into `dir/src/<service>` with Rojo's syncback, and
 * `dir/default.project.json` mapping the ones that hold anything; then lists the scripts that stay
 * in Studio (with Lune) and those syncback kept in binary models. `dir` must have no `src/` and no
 * project file. Throws when syncback fails, saying what to do.
 */
export function extractPlace(dir: string, place: string, tools: { rojo: Run; lune: Run }): Extracted {
	const temp = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-place-"));
	try {
		let services: string[] = [...CODE_SERVICES];
		const project = path.join(temp, "default.project.json");
		// Syncback refuses a project that names a service the place lacks, and says which: drop it and go again.
		for (;;) {
			fs.writeFileSync(project, JSON.stringify({ name: "place", tree: placeTree(services) }, undefined, "\t"));
			for (const service of services) {
				fs.mkdirSync(path.join(temp, "src", service.split(".").at(-1) ?? ""), { recursive: true });
			}
			const run = tools.rojo(["syncback", project, "--input", place, "--non-interactive"]);
			if (run.status === 0) break;
			const missing = missingServices(run.output, services);
			if (missing.length === 0) throw new Error(syncbackProblem(run.output));
			services = services.filter((service) => !missing.includes(service));
		}
		const kept = services.filter((service) => !isEmpty(path.join(temp, "src", service.split(".").at(-1) ?? "")));
		// A place without code still gets a mapped folder, so the project has somewhere to put it.
		if (kept.length === 0) kept.push("ServerScriptService");
		for (const service of kept) {
			const name = service.split(".").at(-1) ?? "";
			fs.mkdirSync(path.join(dir, "src", name), { recursive: true });
			const from = path.join(temp, "src", name);
			if (fs.existsSync(from)) fs.cpSync(from, path.join(dir, "src", name), { recursive: true });
		}
		keepEmptyFolders(path.join(dir, "src"));
		fs.writeFileSync(
			path.join(dir, "default.project.json"),
			`${JSON.stringify({ name: path.basename(dir), tree: placeTree(kept) }, undefined, "\t")}\n`,
		);
		const map = tools.rojo(["sourcemap", "default.project.json"]);
		const inModels = map.status === 0 ? scriptsInModels(parseSourcemap(map.output)) : [];
		const script = path.join(temp, "list-scripts.luau");
		fs.writeFileSync(script, LIST_SCRIPTS);
		const listed = tools.lune(["run", script, place]);
		const outside = listed.status === 0 ? outsideScripts(listed.output, kept) : undefined;
		return { services: kept, outside, inModels };
	} finally {
		fs.rmSync(temp, { recursive: true, force: true });
	}
}

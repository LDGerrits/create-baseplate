// The requires between the game's modules, read through the sourcemap, and the ones that break the
// layers (layers.ts).
import path from "node:path";
import { luauCode } from "./code.ts";
import { LAYERS, type Layer, rootOf } from "./layers.ts";

export interface SourcemapNode {
	name: string;
	className?: string;
	filePaths?: string[];
	children?: SourcemapNode[];
}

interface Instance {
	name: string;
	parent: Instance | undefined;
	children: Map<string, Instance>;
	file: string | undefined;
}

const SCRIPT_FILE = /\.luau?$/;

function instancesOf(sourcemap: SourcemapNode, dir: string) {
	const byFile = new Map<string, Instance>();
	const build = (node: SourcemapNode, parent: Instance | undefined): Instance => {
		const found = node.filePaths?.find((file) => SCRIPT_FILE.test(file));
		const instance: Instance = {
			name: node.name,
			parent,
			children: new Map(),
			file: found === undefined ? undefined : toRepoPath(found, dir),
		};
		if (instance.file !== undefined && !byFile.has(instance.file)) byFile.set(instance.file, instance);
		for (const child of node.children ?? []) {
			const built = build(child, instance);
			if (!instance.children.has(built.name)) instance.children.set(built.name, built);
		}
		return instance;
	};
	return { root: build(sourcemap, undefined), byFile };
}

function toRepoPath(file: string, dir: string): string {
	const normal = file.replaceAll("\\", "/");
	const absolute = /^([A-Za-z]:)?\//.test(normal);
	return (
		absolute ? path.posix.relative(process.cwd().replaceAll("\\", "/"), normal) : path.posix.join(dir, normal)
	).replace(/^\.\//, "");
}

function argumentOf(text: string, open: number): string | undefined {
	let depth = 0;
	for (let at = open; at < text.length; at++) {
		if (text[at] === "(") depth++;
		else if (text[at] === ")" && --depth === 0) return text.slice(open + 1, at);
	}
	return undefined;
}

function aliasesOf(text: string): Map<string, string> {
	const aliases = new Map<string, string>();
	for (const [, name, expression] of text.matchAll(/^local\s+(\w+)\s*(?::[^=\n]+)?=\s*(.+?)\s*$/gm)) {
		if (name !== undefined && expression !== undefined) aliases.set(name, expression);
	}
	return aliases;
}

function follow(
	expression: string,
	script: Instance,
	root: Instance,
	aliases: Map<string, string>,
	depth = 0,
): Instance | undefined {
	if (depth > 8) return undefined;
	const text = expression.trim();
	const head = /^([A-Za-z_]\w*)/.exec(text);
	if (head === null || head[1] === undefined) return undefined;
	let current: Instance | undefined;
	let rest = text.slice(head[0].length);
	const name = head[1];
	if (name === "script") current = script;
	else if (name === "game") current = root;
	else if (name === "workspace") current = root.children.get("Workspace");
	else if (aliases.has(name)) {
		const target = aliases.get(name) as string;
		const own = new Map(aliases);
		own.delete(name);
		current = follow(target, script, root, own, depth + 1);
	} else current = root.children.get(name);
	const step =
		/^(?:\s*\.\s*([A-Za-z_]\w*)|\s*\[\s*["']([^"']+)["']\s*\]|\s*:\s*(GetService|WaitForChild|FindFirstChild)\s*\(\s*["']([^"']+)["'][^)]*\))/;
	while (current !== undefined && rest.trim() !== "") {
		const match = step.exec(rest);
		if (match === null) return undefined;
		rest = rest.slice(match[0].length);
		const child = match[1] ?? match[2] ?? match[4];
		if (match[1] === "Parent") current = current.parent;
		else if (child !== undefined) current = current.children.get(child);
		else return undefined;
	}
	return rest.trim() === "" ? current : undefined;
}

export function requireEdges(
	sourcemap: SourcemapNode,
	dir: string,
	files: Set<string>,
	read: (file: string) => string,
): [string, string][] {
	const { root, byFile } = instancesOf(sourcemap, dir);
	const edges: [string, string][] = [];
	for (const [file, script] of byFile) {
		if (!files.has(file)) continue;
		const text = luauCode(read(file));
		const aliases = aliasesOf(text);
		for (const call of text.matchAll(/\brequire\s*\(/g)) {
			const argument = argumentOf(text, call.index + call[0].length - 1);
			if (argument === undefined) continue;
			const target = follow(argument, script, root, aliases)?.file;
			if (target !== undefined && files.has(target) && target !== file) edges.push([file, target]);
		}
	}
	return edges;
}

export function layerErrors(edges: [string, string][], roots: string[]): string[] {
	const errors: string[] = [];
	const seen = new Set<string>();
	const module = (file: string) => {
		const root = rootOf(file, roots) as string;
		const [layer, name] = file.slice(root.length + 1).split("/");
		return { root, layer: layer as string, name: name as string, label: layer === "app" ? "app" : `${layer}/${name}` };
	};
	for (const [from, to] of edges) {
		const a = module(from);
		const b = module(to);
		const lower = LAYERS.indexOf(a.layer as Layer);
		const upper = LAYERS.indexOf(b.layer as Layer);
		let error: string | undefined;
		if (a.root === "projects/common/src" && b.root.startsWith("projects/") && b.root !== a.root) {
			error = `${from} requires ${to}: the shared code never requires a place, whose code the other places lack. Move what both need into projects/common/src.`;
		} else if (
			a.root !== b.root &&
			a.root.startsWith("projects/") &&
			b.root.startsWith("projects/") &&
			b.root !== "projects/common/src"
		) {
			error = `${from} requires ${to}: a place never requires another place. Move what both need into projects/common/src.`;
		} else if (lower >= 0 && upper >= 0 && upper < lower) {
			if (a.layer === "features")
				error = `${a.label} requires app/: a feature never requires app/, which only starts it. Move what it needs into the feature, game/<system>/ or platform/<module>/.`;
			else if (a.layer === "game" && b.layer === "features")
				error = `${a.label} requires ${b.label}. game/ never knows a feature: have the feature register with ${a.label}, or move the code into the feature.`;
			else if (a.layer === "game")
				error = `${a.label} requires app/. game/ never knows app/: move what it needs into game/<system>/ or platform/<module>/.`;
			else
				error = `${a.label} requires ${b.label}. platform/ is game-agnostic and never requires game/, features/ or app/: move the code into game/<system>/, or pass what it needs in as arguments.`;
		}
		if (error === undefined) continue;
		const key = error.startsWith(a.label) ? `${a.root}|${a.label}|${b.label}` : `${from}|${to}`;
		if (seen.has(key)) continue;
		seen.add(key);
		errors.push(error.startsWith(from) ? error : `${error} (${from} requires ${to})`);
	}
	return errors;
}

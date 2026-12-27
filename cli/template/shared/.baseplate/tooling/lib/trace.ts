// The engine names a script by its place in the game. These say which file that is.
import fs from "node:fs";
import { SourceMap } from "node:module";
import path from "node:path";
import { pathsIn } from "./game.ts";

const PACKAGES = /(^|\/)(Packages|ServerPackages|DevPackages|node_modules)(\/|$)/;

/** Each Luau script the project mounts, by its instance path. A project may mount a file by itself. */
export function scriptsOf(project: string): Map<string, string> {
	const { tree, globIgnorePaths = [] } = JSON.parse(fs.readFileSync(project, "utf8")) as {
		tree?: unknown;
		globIgnorePaths?: string[];
	};
	const ignored = (file: string) => globIgnorePaths.some((glob) => path.matchesGlob(file, glob));
	const scripts = new Map<string, string>();
	for (const { instance, path: mount } of pathsIn(tree)) {
		if (PACKAGES.test(mount) || !fs.existsSync(mount)) continue;
		if (!fs.statSync(mount).isDirectory()) {
			if (mount.endsWith(".luau") && !ignored(mount)) scripts.set(instance.join("."), mount);
			continue;
		}
		for (const file of fs.readdirSync(mount, { recursive: true, encoding: "utf8" })) {
			const parts = file.split(path.sep);
			const at = path.posix.join(mount, ...parts);
			if (!file.endsWith(".luau") || ignored(at)) continue;
			const name = (parts.pop() ?? "").replace(/(\.server|\.client)?\.luau$/, "");
			scripts.set([...instance, ...parts, ...(name === "init" ? [] : [name])].join("."), at);
		}
	}
	return scripts;
}

/** The file a script was compiled from, by its source map, else the script itself; from the game's root. */
export function sourceOf(file: string): string {
	try {
		const { sources } = JSON.parse(fs.readFileSync(`${file}.map`, "utf8")) as { sources?: string[] };
		if (sources?.[0] !== undefined) return shown(path.resolve(path.dirname(file), sources[0]));
	} catch {}
	return shown(file);
}

/** A player's copy of a script is the one in the container it was copied from. */
export const mounted = (instance: string) =>
	instance
		.replace(/^Players\.[^.]+\.PlayerScripts\./, "StarterPlayer.StarterPlayerScripts.")
		.replace(/^Players\.[^.]+\.PlayerGui\./, "StarterGui.")
		.replace(/^Players\.[^.]+\.Backpack\./, "StarterPack.")
		.replace(/^Workspace\.[^.]+\./, "StarterPlayer.StarterCharacterScripts.");

/** Where each player's copy of it is, for a script that a running game has only copies of. */
export const copied = (instance: string) => {
	const to = instance
		.replace(/^StarterPlayer\.StarterPlayerScripts\./, "Players.LocalPlayer.PlayerScripts.")
		.replace(/^StarterPlayer\.StarterCharacterScripts\./, "Players.LocalPlayer.Character.")
		.replace(/^StarterGui\./, "Players.LocalPlayer.PlayerGui.")
		.replace(/^StarterPack\./, "Players.LocalPlayer.Backpack.");
	return to === instance ? undefined : to;
};

const shown = (file: string) => path.relative(process.env.ROOT ?? process.cwd(), path.resolve(file));

/** Puts the source file and line after every `Instance.Path:line` in the text, through a source map where one exists. */
export function sourceNamer(scripts: Map<string, string>): (text: string) => string {
	const maps = new Map<string, SourceMap | undefined>();
	const origin = (file: string, line: number): string | undefined => {
		if (!maps.has(file)) {
			try {
				maps.set(file, new SourceMap(JSON.parse(fs.readFileSync(`${file}.map`, "utf8"))));
			} catch {
				maps.set(file, undefined);
			}
		}
		const map = maps.get(file);
		if (map === undefined) return `${shown(file)}:${line}`;
		// The line's first mapped segment, or its last when none starts the line.
		for (const column of [0, Number.MAX_SAFE_INTEGER]) {
			const entry = map.findEntry(line - 1, column) as {
				generatedLine?: number;
				originalSource?: string;
				originalLine?: number;
			};
			if (entry.generatedLine === line - 1 && entry.originalSource !== undefined)
				return `${shown(path.resolve(path.dirname(file), entry.originalSource))}:${(entry.originalLine ?? 0) + 1}`;
		}
		return undefined;
	};
	return (text) =>
		text.replace(/[\w@-]+(?:\.[\w@-]+)+:(\d+)/g, (frame, line: string) => {
			const instance = frame.slice(0, frame.lastIndexOf(":"));
			const file = scripts.get(instance) ?? scripts.get(mounted(instance));
			const source = file === undefined ? undefined : origin(file, Number(line));
			return source === undefined ? frame : `${frame} → ${source}`;
		});
}

// A frame of an installed package's code: Wally's (Packages._Index) or npm's.
const PACKAGE_FRAME = /^\s*\S*(\._Index\.|\bnode_modules\.)\S*:\d+(\s|$)/;

// React raises an error it caught again, as its scheduler's, with the first one's message and trace between rules.
const REACT = /^.*\n-+ Error caught by React -+\n([\s\S]*?)\n-+ Error caught by React -+\n/;

/** Folds each run of an installed package's frames into a count: the game's own frames are the ones to read. */
export function foldPackageFrames(text: string): string {
	const lines: string[] = [];
	let folded = 0;
	let indent = "";
	const flush = () => {
		if (folded > 0) lines.push(`${indent}… ${folded} frame${folded === 1 ? "" : "s"} in packages`);
		folded = 0;
	};
	for (const line of text.replace(REACT, "$1\n").split("\n")) {
		if (PACKAGE_FRAME.test(line)) {
			if (folded === 0) indent = /^\s*/.exec(line)?.[0] ?? "";
			folded++;
			continue;
		}
		flush();
		lines.push(line);
	}
	flush();
	return lines.join("\n");
}

/** An error's trace as `foldPackageFrames` shows it, or nothing when no frame in it is the game's. */
export function gameTrace(trace: string | undefined, withSources: (text: string) => string): string | undefined {
	const folded = foldPackageFrames(withSources(trace?.trim() ?? ""));
	return folded.split("\n").some((line) => line.trim() !== "" && !line.trim().startsWith("… ")) ? folded : undefined;
}

import fs from "node:fs";
import path from "node:path";
import { SYMLINKS_FILE, templateBase } from "../../base/template.ts";
import type { Language } from "../add-ons/language.ts";
import { adoptionProblem } from "../adopt/adopt.ts";
import { detectProject } from "../adopt/detect.ts";

const KEPT = new Set([".git", "LICENSE", "LICENSE.md", "LICENSE.txt", ".DS_Store", "Thumbs.db"]);
const REPLACED = new Set(["README.md", ".gitignore", ".gitattributes"]);

/** Why the game can't be created in `dir`, if it can't. */
export function folderProblem(dir: string): string | undefined {
	if (!fs.existsSync(dir)) return undefined;
	if (!fs.statSync(dir).isDirectory()) return `${dir} is a file. Pick a folder.`;
	const project = detectProject(dir);
	if (project !== undefined) {
		const problem = adoptionProblem(project, undefined, dir);
		if (problem !== undefined) return `${dir} already holds a Roblox project. ${problem}`;
		return `${dir} already holds a Roblox project. To add Baseplate to it, run create-baseplate adopt ${dir} (--tools-only for the tools without the agent setup); for a new game, pick a new folder.`;
	}
	const others = fs.readdirSync(dir).filter((file) => !KEPT.has(file) && !REPLACED.has(file));
	return others.length === 0
		? undefined
		: `${dir} already has files in it (${others.join(", ")}). Move them out, or pick a new folder: a game starts in an empty one, since its first commit holds every file in it.`;
}

/**
 * Copies the language's base template into `dir`, which must be missing, empty or a new repo (see
 * KEPT and REPLACED). Returns the files the template replaced.
 */
export function scaffoldProject(dir: string, language: Language): string[] {
	const problem = folderProblem(dir);
	if (problem !== undefined) throw new Error(problem);
	const present = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
	fs.cpSync(templateBase(language), dir, { recursive: true });

	// npm drops .gitignore files from packages, so the template ships them as _gitignore.
	for (const file of fs.readdirSync(dir, { recursive: true, encoding: "utf8" })) {
		if (path.basename(file) === "_gitignore") {
			fs.renameSync(path.join(dir, file), path.join(dir, path.dirname(file), ".gitignore"));
		}
	}

	// npm doesn't pack symbolic links either, so they're listed in a file and made here.
	const listFile = path.join(dir, SYMLINKS_FILE);
	const links = JSON.parse(fs.readFileSync(listFile, "utf8")) as Record<string, string>;
	fs.rmSync(listFile);
	for (const [link, target] of Object.entries(links)) {
		const at = path.join(dir, link);
		try {
			fs.symlinkSync(target, at);
		} catch {
			// Windows without the right to make symbolic links: copy what it points at.
			fs.cpSync(path.resolve(path.dirname(at), target), at, { recursive: true });
		}
	}
	return present.filter((file) => REPLACED.has(file));
}

/**
 * Removes the template's tests of its own tooling (the hooks' and scripts'), once the add-ons have
 * edited the tooling: they test Baseplate's code, which the game's developers don't change.
 */
export function dropToolingTests(dir: string) {
	for (const folder of [".baseplate/tooling/hooks", ".baseplate/tooling/scripts"]) {
		for (const file of fs.readdirSync(path.join(dir, folder))) {
			if (file.endsWith(".test.ts")) fs.rmSync(path.join(dir, folder, file));
		}
	}
}

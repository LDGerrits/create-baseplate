import fs from "node:fs";
import path from "node:path";
import { templateEmpty } from "../../base/template.ts";
import type { Language } from "../add-ons/language.ts";
import { adoptionProblem } from "../adopt/adopt.ts";
import { detectProject } from "../adopt/detect.ts";
import { copyBaseFile, copyTemplateFile, makeLink } from "../kit/compose.ts";
import { baseFiles, baseLinks, isKitFile, type Kit, kitOf } from "../kit/kit.ts";

const KEPT = new Set([".git", "LICENSE", "LICENSE.md", "LICENSE.txt", ".DS_Store", "Thumbs.db"]);
const REPLACED = new Set(["README.md", ".gitignore", ".gitattributes"]);

/** Why the game can't be created in `dir` whatever else it holds: a file, or a Roblox project. */
export function folderBlocker(dir: string): string | undefined {
	if (!fs.existsSync(dir)) return undefined;
	if (!fs.statSync(dir).isDirectory()) return `${dir} is a file. Pick a folder.`;
	const project = detectProject(dir);
	if (project === undefined) return undefined;
	const problem = adoptionProblem(project, undefined, dir);
	if (problem !== undefined) return `${dir} already holds a Roblox project. ${problem}`;
	return `${dir} already holds a Roblox project. To add Baseplate to it, run create-baseplate adopt ${dir} (--tools-only for the tools without the agent setup); for a new game, pick a new folder.`;
}

/** What `dir` holds beyond what a fresh repo has (see KEPT and REPLACED): a game can't start among it. */
export function otherFiles(dir: string): string[] {
	if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return [];
	return fs.readdirSync(dir).filter((file) => !KEPT.has(file) && !REPLACED.has(file));
}

/** Why the game can't be created in `dir`, if it can't. */
export function folderProblem(dir: string): string | undefined {
	const blocker = folderBlocker(dir);
	if (blocker !== undefined) return blocker;
	const others = otherFiles(dir);
	return others.length === 0
		? undefined
		: `${dir} already has files in it (${others.join(", ")}). A game starts in an empty folder, since its first commit holds every file in it.`;
}

/**
 * Copies the language's starter into `dir`, which must be missing, empty or a new repo (see KEPT
 * and REPLACED): the files of its base template that the kit doesn't list, which `composeKit` adds
 * next. Returns the files the template replaced.
 */
export function scaffoldProject(dir: string, language: Language, kit: Kit = kitOf(language)): string[] {
	const problem = folderProblem(dir);
	if (problem !== undefined) throw new Error(problem);
	const present = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
	const links = baseLinks(language);
	for (const file of baseFiles(language)) {
		if (isKitFile(kit, file)) continue;
		const link = links[file];
		if (link === undefined) copyBaseFile(language, dir, file);
		else makeLink(path.join(dir, file), link);
	}
	return present.filter((file) => REPLACED.has(file));
}

/** Every file of a language's empty project, from its root, with `/`. */
export function emptyFiles(language: Language): string[] {
	const empty = templateEmpty(language);
	return fs
		.readdirSync(empty, { recursive: true, withFileTypes: true })
		.filter((entry) => !entry.isDirectory())
		.map((entry) =>
			path
				.relative(empty, path.join(entry.parentPath, entry.name))
				.split(path.sep)
				.join("/")
				.replace(/(^|\/)_gitignore$/, "$1.gitignore"),
		)
		.sort();
}

/**
 * Copies the language's empty project into `dir`, which must be missing, empty or a new repo: its own
 * files only, a Rojo project in Rojo's standard layout. The kit comes next, from `composeKit`.
 * Returns the files it replaced.
 */
export function scaffoldEmpty(dir: string, language: Language): string[] {
	const problem = folderProblem(dir);
	if (problem !== undefined) throw new Error(problem);
	const present = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
	for (const file of emptyFiles(language)) copyTemplateFile(templateEmpty(language), dir, file);
	return present.filter((file) => REPLACED.has(file));
}

/**
 * Removes the template's tests of its own tooling (the hooks' and scripts'), once the add-ons have
 * edited the tooling: they test Baseplate's code, which the game's developers don't change.
 */
export function dropToolingTests(dir: string) {
	for (const folder of [".baseplate/tooling/hooks", ".baseplate/tooling/lib", ".baseplate/tooling/scripts"]) {
		for (const file of fs.readdirSync(path.join(dir, folder))) {
			if (file.endsWith(".test.ts")) fs.rmSync(path.join(dir, folder, file));
		}
	}
}

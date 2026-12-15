import fs from "node:fs";
import path from "node:path";
import { templateEmpty } from "../../base/template.ts";
import type { Language } from "../add-ons/language.ts";
import { adoptionProblem } from "../adopt/adopt.ts";
import { detectProject } from "../adopt/detect.ts";
import { copyBaseFile, copyTemplateFile, makeLink } from "../kit/compose.ts";
import { baseFiles, baseLinks, isKitFile, type Kit, kitOf } from "../kit/kit.ts";
import { readRecord } from "./origin.ts";

const KEPT = new Set([".git", "LICENSE", "LICENSE.md", "LICENSE.txt", ".DS_Store", "Thumbs.db"]);
export const REPLACED = new Set(["README.md", ".gitignore", ".gitattributes"]);

export function folderBlocker(dir: string): string | undefined {
	if (!fs.existsSync(dir)) return undefined;
	if (!fs.statSync(dir).isDirectory()) return `${dir} is a file. Pick a folder.`;
	if (hasBaseplate(dir)) {
		return `${dir} is a Baseplate game already. To bring it to this version, run create-baseplate upgrade in it; for a new game, pick a new folder.`;
	}
	const project = detectProject(dir);
	if (project === undefined) return undefined;
	const problem = adoptionProblem(project, undefined, dir);
	if (problem !== undefined) return `${dir} already holds a Roblox project. ${problem}`;
	return `${dir} already holds a Roblox project. To add Baseplate to it, run create-baseplate adopt ${dir} (--tools-only for the tools without the agent setup); for a new game, pick a new folder.`;
}

/** A game created by Baseplate, or a project given the whole agent setup: a project given only the tools can still take it. */
export function hasBaseplate(dir: string): boolean {
	const record = readRecord(dir);
	return record !== undefined && record.adopted !== "tools";
}

export function otherFiles(dir: string): string[] {
	if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return [];
	return fs.readdirSync(dir).filter((file) => !KEPT.has(file) && !REPLACED.has(file));
}

export function folderProblem(dir: string): string | undefined {
	const blocker = folderBlocker(dir);
	if (blocker !== undefined) return blocker;
	const others = otherFiles(dir);
	return others.length === 0
		? undefined
		: `${dir} already has files in it (${others.join(", ")}). A game starts in an empty folder, since its first commit holds every file in it.`;
}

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

export function scaffoldEmpty(dir: string, language: Language): string[] {
	const problem = folderProblem(dir);
	if (problem !== undefined) throw new Error(problem);
	const present = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
	for (const file of emptyFiles(language)) copyTemplateFile(templateEmpty(language), dir, file);
	return present.filter((file) => REPLACED.has(file));
}

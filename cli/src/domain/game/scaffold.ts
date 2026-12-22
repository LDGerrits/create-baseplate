import fs from "node:fs";
import path from "node:path";
import { cliCommand, shellWord } from "../../base/cli-command.ts";
import { templateEmpty } from "../../base/template.ts";
import type { Language } from "../add-ons/language.ts";
import { adoptionProblem } from "../adopt/adopt.ts";
import { detectProject } from "../adopt/detect.ts";
import { copyBaseFile, copyTemplateFile, makeLink } from "../kit/compose.ts";
import { baseFiles, baseLinks, isKitFile, type Kit, kitOf } from "../kit/kit.ts";
import { hasNoCommits, isCommitted, isTracked } from "./git.ts";
import { readOrigin, readRecord } from "./origin.ts";

const KEPT = new Set([".git", "LICENSE", "LICENSE.md", "LICENSE.txt", ".DS_Store", "Thumbs.db"]);
const REPLACED = new Set(["README.md", ".gitignore", ".gitattributes"]);

export function folderBlocker(dir: string): string | undefined {
	if (!fs.existsSync(dir)) return undefined;
	if (!fs.statSync(dir).isDirectory()) return `${dir} is a file. Pick a folder.`;
	if (hasBaseplate(dir))
		return `${dir} is a Baseplate game already. ${gameNextStep(dir)}; for a new game, pick a new folder.`;
	const project = detectProject(dir);
	if (project === undefined) return undefined;
	const problem = adoptionProblem(project, undefined, dir);
	if (problem !== undefined) return `${dir} already holds a Roblox project. ${problem}`;
	return `${dir} already holds a Roblox project. To add Baseplate to it, run ${cliCommand(`adopt ${shellWord(dir)}`)} (--tools-only for the tools without the agent setup); for a new game, pick a new folder.`;
}

/** A game created by Baseplate, or a project given the whole agent setup: a project given only the tools can still take it. */
export function hasBaseplate(dir: string): boolean {
	const record = readRecord(dir);
	return record !== undefined && record.adopted !== "tools";
}

/** What pnpm writes once it has installed the kit's packages. */
export const KIT_INSTALLED = ".baseplate/tooling/node_modules/.modules.yaml";
const isKitInstalled = (dir: string) => fs.existsSync(path.join(dir, KIT_INSTALLED));

const ADOPTED = ".baseplate/tooling/node_modules/.adopted";

/** Called once the first check has recorded the problems the project's code has already, which setup leaves out. */
export function finishAdoption(dir: string) {
	fs.mkdirSync(path.dirname(path.join(dir, ADOPTED)), { recursive: true });
	fs.writeFileSync(path.join(dir, ADOPTED), "");
}
export const isAdoptionFinished = (dir: string) =>
	fs.existsSync(path.join(dir, ADOPTED)) || isTracked(dir, "mise.toml");

/** What to do in a folder that holds a Baseplate game: finish setting it up, as after a Ctrl-C, or upgrade it. */
export function gameNextStep(dir: string): string {
	const origin = readOrigin(dir);
	const adopted = origin?.adopted !== undefined;
	const adopting = adopted && !isAdoptionFinished(dir);
	if (!adopting && isKitInstalled(dir) && (adopted || !hasNoCommits(dir)))
		return "To bring it to the latest version, run `mise run upgrade` in it";
	return `To finish setting it up, run \`${cliCommand(adopting ? "adopt" : "setup", origin?.version)}\` in it`;
}

const entries = (dir: string) => (fs.existsSync(dir) && fs.statSync(dir).isDirectory() ? fs.readdirSync(dir) : []);

/** The README, .gitignore and .gitattributes that the template's replace: only where git has them as they are. */
export const replacedFiles = (dir: string) =>
	entries(dir)
		.filter((file) => REPLACED.has(file) && isCommitted(dir, file))
		.sort();

export function otherFiles(dir: string): string[] {
	const replaced = new Set(replacedFiles(dir));
	return entries(dir).filter((file) => !KEPT.has(file) && !replaced.has(file));
}

export function folderProblem(dir: string): string | undefined {
	const blocker = folderBlocker(dir);
	if (blocker !== undefined) return blocker;
	const others = otherFiles(dir).sort();
	if (others.length === 0) return undefined;
	const unsaved = others.filter((file) => REPLACED.has(file));
	const them = unsaved.length > 1 ? "them" : "it";
	const replacing =
		unsaved.length === 0
			? ""
			: ` The game's own would replace ${unsaved.join(" and ")}, which git doesn't have as ${unsaved.length > 1 ? "they are" : "it is"}: commit ${them} first, or move ${them} out.`;
	return `${dir} already has files in it (${others.join(", ")}). A game starts in an empty folder, since its first commit holds every file in it.${replacing}`;
}

export function scaffoldProject(dir: string, language: Language, kit: Kit = kitOf(language)): string[] {
	const problem = folderProblem(dir);
	if (problem !== undefined) throw new Error(problem);
	const replaced = replacedFiles(dir);
	const links = baseLinks(language);
	for (const file of baseFiles(language)) {
		if (isKitFile(kit, file)) continue;
		const link = links[file];
		if (link === undefined) copyBaseFile(language, dir, file);
		else makeLink(path.join(dir, file), link);
	}
	return replaced;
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
	const replaced = replacedFiles(dir);
	for (const file of emptyFiles(language)) copyTemplateFile(templateEmpty(language), dir, file);
	return replaced;
}

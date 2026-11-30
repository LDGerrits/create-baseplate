import fs from "node:fs";
import path from "node:path";
import { templateBase } from "../../base/template.ts";
import { replaceExact } from "../../base/text-edit.ts";
import type { Language } from "../add-ons/language.ts";
import {
	baseFiles,
	baseLinks,
	holds,
	type Kit,
	kitEntry,
	kitOf,
	kitSource,
	modelOf,
	TASKS_FILE,
	tasksLeftOut,
	variantFiles,
} from "./kit.ts";
import { addKitPackages, kitMise, kitMiseLock } from "./project-files.ts";
import { removeTasks } from "./tasks.ts";

/** Makes a symbolic link, or, where the system won't let it (Windows without the right), a copy of what it points at. */
export function makeLink(at: string, target: string) {
	fs.mkdirSync(path.dirname(at), { recursive: true });
	try {
		fs.symlinkSync(target, at);
	} catch {
		fs.cpSync(path.resolve(path.dirname(at), target), at, { recursive: true });
	}
}

/** Copies one file of a template folder (`base/` unless said) to the same place in `dir`, with its mode. */
export function copyTemplateFile(from: string, dir: string, file: string) {
	// npm drops .gitignore files from packages, so a built template holds them as _gitignore.
	const packed = path.join(from, file.replace(/(^|\/)\.gitignore$/, "$1_gitignore"));
	const source = fs.existsSync(packed) ? packed : path.join(from, file);
	fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
	fs.cpSync(source, path.join(dir, file));
}

/** Copies one file of the language's `base/` to the same place in `dir`, with its mode. */
export const copyBaseFile = (language: Language, dir: string, file: string) =>
	copyTemplateFile(templateBase(language), dir, file);

/**
 * Writes the kit the project in `dir` qualifies for: the files of the language's `base/` that
 * kit.json lists (or of the folder an entry takes its files from), where their conditions hold for
 * the project's model (made from the files in `dir`, so the starter and package.json's `baseplate`
 * block must be there), then the kit's edits, and the mise.toml and package.json a project without
 * its own needs. Returns the files it wrote.
 */
export function composeKit(dir: string, language: Language, kit: Kit = kitOf(language)): string[] {
	const model = modelOf(dir);
	const links = baseLinks(language);
	const written: string[] = [];
	for (const file of [...new Set([...baseFiles(language), ...variantFiles(language, kit)])].sort()) {
		const entry = kitEntry(kit, model, file);
		if (entry === undefined || !holds(model, entry.when)) continue;
		const link = entry.from === undefined ? links[file] : undefined;
		if (link === undefined) copyTemplateFile(kitSource(language, entry), dir, file);
		else makeLink(path.join(dir, file), link);
		written.push(file);
	}
	const mise = path.join(dir, "mise.toml");
	if (!fs.existsSync(mise)) fs.writeFileSync(mise, kitMise(language, kit, model));
	const lock = path.join(dir, "mise.lock");
	if (!fs.existsSync(lock)) {
		const locked = kitMiseLock(language, fs.readFileSync(mise, "utf8"));
		if (locked !== undefined) fs.writeFileSync(lock, locked);
	}
	addKitPackages(dir, language, kit, model);
	const left = tasksLeftOut(kit, model);
	if (left.length > 0) {
		const tasks = path.join(dir, TASKS_FILE);
		fs.writeFileSync(tasks, removeTasks(fs.readFileSync(tasks, "utf8"), left));
	}
	for (const edit of kit.edits ?? []) {
		if (!holds(model, edit.when)) continue;
		const at = path.join(dir, edit.file);
		fs.writeFileSync(at, replaceExact(fs.readFileSync(at, "utf8"), edit.from, edit.to, `kit.json: ${edit.file}`));
	}
	return written;
}

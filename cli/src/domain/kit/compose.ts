import fs from "node:fs";
import path from "node:path";
import { templateBase } from "../../base/template.ts";
import { replaceExact } from "../../base/text-edit.ts";
import type { Language } from "../add-ons/language.ts";
import {
	baseFiles,
	baseLinks,
	holds,
	isKitFile,
	type Kit,
	kitHas,
	kitOf,
	modelOf,
	TASKS_FILE,
	tasksLeftOut,
} from "./kit.ts";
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

/** Copies one file of the language's `base/` to the same place in `dir`, with its mode. */
export function copyBaseFile(language: Language, dir: string, file: string) {
	const base = templateBase(language);
	// npm drops .gitignore files from packages, so a built template holds them as _gitignore.
	const packed = path.join(base, file.replace(/(^|\/)\.gitignore$/, "$1_gitignore"));
	const from = fs.existsSync(packed) ? packed : path.join(base, file);
	fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
	fs.cpSync(from, path.join(dir, file));
}

/**
 * Writes the kit the project in `dir` qualifies for: the files of the language's `base/` that
 * kit.json lists, where their conditions hold for the project's model (made from the files in
 * `dir`, so the starter and package.json's `baseplate` block must be there), then the kit's edits.
 * Returns the files it wrote.
 */
export function composeKit(dir: string, language: Language, kit: Kit = kitOf(language)): string[] {
	const model = modelOf(dir);
	const links = baseLinks(language);
	const written: string[] = [];
	for (const file of baseFiles(language)) {
		if (!isKitFile(kit, file) || !kitHas(kit, model, file)) continue;
		const link = links[file];
		if (link === undefined) copyBaseFile(language, dir, file);
		else makeLink(path.join(dir, file), link);
		written.push(file);
	}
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

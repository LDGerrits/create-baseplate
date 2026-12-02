import fs from "node:fs";
import path from "node:path";
import { templateBase } from "../../base/template.ts";
import { replaceExact } from "../../base/text-edit.ts";
import type { Language } from "../add-ons/language.ts";
import { composeMarked, hasMarkers } from "./agents.ts";
import {
	baseFiles,
	baseLinks,
	holds,
	type Kit,
	kitEntry,
	kitOf,
	kitSource,
	type Model,
	modelOf,
	TASKS_FILE,
	tasksLeftOut,
	variantFiles,
} from "./kit.ts";
import { KIT_TOOLS_FILE, kitToolsText, kitToolVersions } from "./kit-tools.ts";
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

export interface ComposeOptions {
	/** The model the conditions read: made from the files in `dir` unless given. */
	model?: Model;
	/**
	 * Where the kit is written, when not `dir`: an existing project's kit is rendered aside, so a file
	 * the project has is never overwritten, and its mise.toml and package.json are the project's own.
	 */
	into?: string;
	/** The name a package.json made for the project takes: the game's. */
	name?: string;
}

/**
 * Writes the kit the project in `dir` qualifies for: the files of the language's `base/` that
 * kit.json lists (or of the folder an entry takes its files from), where their conditions hold for
 * the project's model (made from the files in `dir`, so the starter and package.json's `baseplate`
 * block must be there), then the kit's edits, and the mise.toml and package.json a project without
 * its own needs. Returns the files it wrote.
 */
export function composeKit(
	dir: string,
	language: Language,
	kit: Kit = kitOf(language),
	options: ComposeOptions = {},
): string[] {
	const model = options.model ?? modelOf(dir);
	const out = options.into ?? dir;
	const links = baseLinks(language);
	const written: string[] = [];
	for (const file of [...new Set([...baseFiles(language), ...variantFiles(language, kit)])].sort()) {
		const entry = kitEntry(kit, model, file);
		if (entry === undefined || !holds(model, entry.when)) continue;
		const link = entry.from === undefined ? links[file] : undefined;
		if (link === undefined) {
			copyTemplateFile(kitSource(language, entry), out, file);
			markDown(path.join(out, file), model);
		} else makeLink(path.join(out, file), link);
		written.push(file);
	}
	// The versions of the tools the tooling runs, which it was built for: sync keeps the game's pins at them.
	if (fs.existsSync(path.dirname(path.join(out, KIT_TOOLS_FILE)))) {
		fs.writeFileSync(path.join(out, KIT_TOOLS_FILE), kitToolsText(kitToolVersions(language, kit)));
		written.push(KIT_TOOLS_FILE);
	}
	if (options.into === undefined) {
		const mise = path.join(dir, "mise.toml");
		if (!fs.existsSync(mise)) fs.writeFileSync(mise, kitMise(language, kit, model));
		const lock = path.join(dir, "mise.lock");
		if (!fs.existsSync(lock)) {
			const locked = kitMiseLock(language, fs.readFileSync(mise, "utf8"));
			if (locked !== undefined) fs.writeFileSync(lock, locked);
		}
		addKitPackages(dir, language, kit, model, options.name === undefined ? {} : { name: options.name });
	}
	const left = tasksLeftOut(kit, model);
	if (left.length > 0) {
		const tasks = path.join(out, TASKS_FILE);
		fs.writeFileSync(tasks, removeTasks(fs.readFileSync(tasks, "utf8"), left));
	}
	for (const edit of kit.edits ?? []) {
		if (!holds(model, edit.when)) continue;
		const at = path.join(out, edit.file);
		fs.writeFileSync(at, replaceExact(fs.readFileSync(at, "utf8"), edit.from, edit.to, `kit.json: ${edit.file}`));
	}
	return written;
}

/** A skill's or rule's text takes the lines and blocks its markers keep for the model. */
function markDown(file: string, model: Model) {
	if (!/\.mdc?$/.test(file)) return;
	const text = fs.readFileSync(file, "utf8");
	if (hasMarkers(text)) fs.writeFileSync(file, composeMarked(text, model));
}

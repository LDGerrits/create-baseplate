import fs from "node:fs";
import path from "node:path";
import { templateBase } from "../../base/template.ts";
import { replaceExact, replaceThrough } from "../../base/text-edit.ts";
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

/** Windows refuses symbolic links without the right to make them. */
export function makeLink(at: string, target: string) {
	fs.mkdirSync(path.dirname(at), { recursive: true });
	try {
		fs.symlinkSync(target, at);
	} catch {
		fs.cpSync(path.resolve(path.dirname(at), target), at, { recursive: true });
	}
}

export function copyTemplateFile(from: string, dir: string, file: string) {
	// npm drops .gitignore files from packages, so a built template holds them as _gitignore.
	const packed = path.join(from, file.replace(/(^|\/)\.gitignore$/, "$1_gitignore"));
	const source = fs.existsSync(packed) ? packed : path.join(from, file);
	fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
	fs.cpSync(source, path.join(dir, file));
}

export const copyBaseFile = (language: Language, dir: string, file: string) =>
	copyTemplateFile(templateBase(language), dir, file);

export interface ComposeOptions {
	model?: Model;
	into?: string;
	name?: string;
}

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
		const text = fs.readFileSync(at, "utf8");
		const where = `kit.json: ${edit.file}`;
		const edited =
			edit.through === undefined
				? replaceExact(text, edit.from, edit.to, where)
				: replaceThrough(text, edit.from, edit.through, edit.to, where);
		fs.writeFileSync(at, edited);
	}
	return written;
}

function markDown(file: string, model: Model) {
	if (!/\.mdc?$/.test(file)) return;
	const text = fs.readFileSync(file, "utf8");
	if (hasMarkers(text)) fs.writeFileSync(file, composeMarked(text, model));
}

/** The tooling's own tests, which a game made for use leaves out. */
export function dropToolingTests(dir: string) {
	for (const folder of [".baseplate/tooling/hooks", ".baseplate/tooling/lib", ".baseplate/tooling/scripts"]) {
		for (const file of fs.readdirSync(path.join(dir, folder))) {
			if (file.endsWith(".test.ts")) fs.rmSync(path.join(dir, folder, file));
		}
	}
}

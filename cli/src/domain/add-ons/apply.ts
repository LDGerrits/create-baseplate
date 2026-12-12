import fs from "node:fs";
import path from "node:path";
import { templateExtras } from "../../base/template.ts";
import { replaceExact, replaceSection } from "../../base/text-edit.ts";
import type { Language } from "./language.ts";
import { manifestOf } from "./manifest.ts";
import { type AddOnChoices, addOns } from "./questions.ts";

export function installAddOns(dir: string, language: Language, chosen: AddOnChoices) {
	for (const addOn of addOns) {
		const name = addOn.name;
		const value = chosen[name] ?? addOn.defaultValue;
		const manifest = manifestOf(language, name, value);
		if (manifest === undefined) continue;
		const from = path.join(templateExtras(language), name, value);

		for (const file of manifest.removeFiles ?? []) fs.rmSync(path.join(dir, file), { force: true, recursive: true });
		const files = path.join(from, "files");
		if (fs.existsSync(files)) fs.cpSync(files, dir, { recursive: true });
		const heading = manifest.replaceAgentsSection;
		if (heading !== undefined) {
			const section = fs.readFileSync(path.join(from, "AGENTS.md"), "utf8");
			editFile(dir, "AGENTS.md", (text) => replaceSection(text, heading, section, "AGENTS.md"));
		}
		for (const { file, from: text, to } of manifest.replaceText ?? []) {
			editFile(dir, file, (content) => replaceExact(content, text, to, `${name}: ${file}`));
		}
	}
}

const editFile = (dir: string, file: string, edit: (text: string) => string) => {
	const at = path.join(dir, file);
	fs.writeFileSync(at, edit(fs.readFileSync(at, "utf8")));
};

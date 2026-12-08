import fs from "node:fs";
import path from "node:path";
import { templateExtras } from "../../base/template.ts";
import { keepMarked, replaceExact, replaceSection } from "../../base/text-edit.ts";
import type { Language } from "./language.ts";
import { manifestOf } from "./manifest.ts";
import { type AddOnChoices, addOnsByLanguage, managedOf } from "./questions.ts";

export function installAddOns(dir: string, language: Language, chosen: AddOnChoices) {
	const questions = addOnsByLanguage[language];
	const full: AddOnChoices = Object.fromEntries(questions.map((q) => [q.name, chosen[q.name] ?? q.defaultValue]));
	const OVERWRITE_OTHERS = ["state", "managed"];
	const ordered = [
		...questions.filter((q) => !OVERWRITE_OTHERS.includes(q.name)),
		...OVERWRITE_OTHERS.flatMap((name) => questions.filter((q) => q.name === name)),
	];
	for (const addOn of ordered) {
		const name = addOn.name;
		const value = chosen[name] ?? addOn.defaultValue;
		const manifest = manifestOf(language, name, value);
		if (manifest === undefined) continue;
		const from = path.join(templateExtras(language), name, value);
		const uiVariant = manifest.byUi?.[chosen.ui ?? ""];
		const managedVariant = manifest.byManaged?.[managedOf(chosen)];
		const variants = (manifest.variants ?? []).filter((variant) => holdsFor(full, variant.when));

		for (const file of manifest.removeFiles ?? []) fs.rmSync(path.join(dir, file), { force: true, recursive: true });
		for (const shared of manifest.include ?? []) fs.cpSync(path.join(from, shared), dir, { recursive: true });
		const files = path.join(from, "files");
		if (fs.existsSync(files)) fs.cpSync(files, dir, { recursive: true });
		if (managedVariant?.files !== undefined) fs.cpSync(path.join(from, managedVariant.files), dir, { recursive: true });
		for (const variant of variants) {
			if (variant.files !== undefined) fs.cpSync(path.join(from, variant.files), dir, { recursive: true });
		}
		const remove = manifest.removeDependencies ?? [];
		if (language === "luau") {
			editWally(dir, "dependencies", uiVariant?.dependencies ?? manifest.dependencies ?? {}, remove);
			editWally(dir, "server-dependencies", manifest.serverDependencies ?? {}, remove);
			editWally(dir, "dev-dependencies", {}, remove);
		} else {
			editPackage(dir, uiVariant?.dependencies ?? manifest.dependencies ?? {}, remove);
		}
		const mise = path.join(from, "mise.toml");
		if (fs.existsSync(mise)) addMise(dir, fs.readFileSync(mise, "utf8"));
		const agents = forChoices(
			fs.readFileSync(
				path.join(from, managedVariant?.agents ?? uiVariant?.agents ?? manifest.agents ?? "AGENTS.md"),
				"utf8",
			),
			full,
		);
		const heading = manifest.replaceAgentsSection;
		if (heading === undefined) addAgentsSection(dir, agents);
		else editFile(dir, "AGENTS.md", (text) => replaceSection(text, heading, agents, "AGENTS.md"));
		for (const { file, from: text, to } of [
			...(manifest.replaceText ?? []),
			...variants.flatMap((variant) => variant.replaceText ?? []),
		]) {
			editFile(dir, file, (content) => replaceExact(content, text, to, `${name}: ${file}`));
		}
	}
}

export function holdsFor(chosen: AddOnChoices, condition: string): boolean {
	return condition.split(",").every((pair) => {
		const [question = "", values = ""] = pair.split("=").map((part) => part.trim());
		const value = chosen[question];
		if (value === undefined) throw new Error(`An add-on condition names "${question}", which isn't a question`);
		return values.split("|").includes(value);
	});
}

export const forChoices = (text: string, chosen: AddOnChoices): string =>
	keepMarked(text, (condition) => holdsFor(chosen, condition));

function editPackage(dir: string, add: Record<string, string>, remove: string[]) {
	const file = path.join(dir, "package.json");
	const pkg = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, Record<string, string> | undefined>;
	const sorted = (entries: Record<string, string>) =>
		Object.fromEntries(
			Object.entries(entries)
				.filter(([name]) => !remove.includes(name))
				.sort(([a], [b]) => a.localeCompare(b)),
		);
	pkg.dependencies = sorted({ ...pkg.dependencies, ...add });
	if (pkg.devDependencies !== undefined) pkg.devDependencies = sorted(pkg.devDependencies);
	fs.writeFileSync(file, `${JSON.stringify(pkg, undefined, "\t")}\n`);
}

function editWally(dir: string, table: string, add: Record<string, string>, remove: string[]) {
	const file = path.join(dir, "wally.toml");
	const toml = fs.readFileSync(file, "utf8");
	const header = `[${table}]`;
	const start = toml.indexOf(`${header}\n`);
	const bodyStart = start === -1 ? toml.length : start + header.length + 1;
	const next = toml.indexOf("\n[", bodyStart);
	const bodyEnd = start === -1 ? toml.length : next === -1 ? toml.length : next + 1;
	const entries = new Map<string, string>();
	for (const line of toml.slice(bodyStart, bodyEnd).split("\n")) {
		const match = /^\s*([\w-]+)\s*=\s*"([^"]*)"/.exec(line);
		if (match?.[1] !== undefined && match[2] !== undefined) entries.set(match[1], match[2]);
	}
	for (const [alias, spec] of Object.entries(add)) entries.set(alias, spec);
	for (const alias of remove) entries.delete(alias);
	if (start === -1 && entries.size === 0) return;
	const body = [...entries]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([alias, spec]) => `${alias} = "${spec}"\n`)
		.join("");
	const rest = toml.slice(bodyEnd);
	fs.writeFileSync(
		file,
		start === -1
			? `${toml.trimEnd()}\n\n${header}\n${body}`
			: `${toml.slice(0, bodyStart)}${body}${rest === "" ? "" : `\n${rest.replace(/^\n+/, "")}`}`,
	);
}

const editFile = (dir: string, file: string, edit: (text: string) => string) => {
	const at = path.join(dir, file);
	fs.writeFileSync(at, edit(fs.readFileSync(at, "utf8")));
};

/** Rogen manages its section at the end of AGENTS.md. */
function addAgentsSection(dir: string, section: string) {
	const file = path.join(dir, "AGENTS.md");
	const agents = fs.readFileSync(file, "utf8");
	const anchors = [agents.search(/^## Releases and updates$/m), agents.indexOf("<!-- rogen -->")];
	const at = anchors.find((index) => index !== -1) ?? agents.length;
	fs.writeFileSync(file, `${agents.slice(0, at)}${section.trim()}\n\n${agents.slice(at)}`);
}

const TOOLS = /^\[tools\]\n([\s\S]*?)(?=^\[|$(?![\s\S]))/m;

export const miseTools = (mise: string) => TOOLS.exec(mise)?.[1];

function addMise(dir: string, fragment: string) {
	const file = path.join(dir, "mise.toml");
	let mise = fs.readFileSync(file, "utf8");
	const tools = TOOLS.exec(fragment);
	if (tools !== null) {
		const start = mise.indexOf("[tools]\n");
		if (start === -1) throw new Error("mise.toml has no [tools] table");
		const next = mise.indexOf("\n[", start);
		const end = mise.slice(0, next).trimEnd().length;
		mise = `${mise.slice(0, end)}\n${tools[1]?.trim()}${mise.slice(end)}`;
		fragment = fragment.replace(tools[0], "");
	}
	const rest = fragment.trim();
	fs.writeFileSync(file, `${mise.trimEnd()}\n${rest === "" ? "" : `\n${rest}\n`}`);
}

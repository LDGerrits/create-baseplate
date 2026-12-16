import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import { docsOnly, isMarkdown } from "../.github/scripts/generate-matrix.ts";
import { type Language, languages } from "../cli/src/domain/add-ons/language.ts";
import { isKitFile, kitOf } from "../cli/src/domain/kit/kit.ts";

export const EMPTY_RECORD = "empty-check-passed";
export const EMPTY_FOLDER = ".check-empty";

export const ROOT_RECORD = "root-check-passed";
export const TEMPLATE_RECORD = "check-passed";
export const DOCS_RECORD = "root-docs-passed";

export type Scope = "none" | "docs" | "full";

const readByChecks = (file: string) => file === "README.md" || file === "cli/README.md" || file.startsWith("www/");

export function scopeOf(files: string[]): Scope {
	if (files.length === 0) return "none";
	if (files.every((file) => isMarkdown(file) && !file.startsWith("cli/template/") && !readByChecks(file)))
		return "none";
	return docsOnly(files) ? "docs" : "full";
}

const inBases = (files: string[]) =>
	files.flatMap((file) =>
		file.startsWith("cli/template/shared/")
			? languages.map(({ value }) => `cli/template/${value}/base/${file.slice("cli/template/shared/".length)}`)
			: [file],
	);

export function templatesOf(files: string[]): string[] {
	const bases = new Map<string, boolean>();
	for (const file of inBases(files)) {
		const base = /^(cli\/template\/[^/]+\/base)\//.exec(file)?.[1];
		if (base !== undefined) bases.set(base, bases.get(base) === true || !isMarkdown(file));
	}
	return [...bases].filter(([, code]) => code).map(([base]) => base);
}

const COMPOSED = new Set(["AGENTS.md", "mise.toml", "package.json"]);

export function emptiesOf(given: string[]): Language[] {
	const files = inBases(given);
	const code = (file: string) =>
		/^cli\/src\/(domain\/(kit|game|agent-files|add-ons)|commands\/(create|sync)|base)\//.test(file) ||
		file === "scripts/check-empty.ts" ||
		file === "cli/template/kit.json";
	if (files.some(code)) return languages.map((language) => language.value);
	return languages
		.map((language) => language.value)
		.filter((language) => {
			const template = `cli/template/${language}/`;
			const kit = kitOf(language);
			return files.some((file) => {
				if (!file.startsWith(template)) return false;
				const inside = file.slice(template.length);
				if (inside.startsWith("empty/") || inside === "kit.json" || inside.startsWith("extras/managed/")) return true;
				if (!inside.startsWith("base/")) return false;
				const base = inside.slice("base/".length);
				return COMPOSED.has(base) || isKitFile(kit, base);
			});
		});
}

const noise = /^(\S+:\s)?(\.+X?\.*|\s*at .*node:(internal|async_hooks).*|\s*[•]\s.*)$/;

export function shorten(output: string, limit = 2400): string {
	const text = stripVTControlCharacters(output)
		.split("\n")
		.filter((line) => !noise.test(line.trimEnd()))
		.join("\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
	return text.length <= limit ? text : `...\n${text.slice(-limit).replace(/^[^\n]*\n/, "")}`;
}

/** This process's environment without the variables git sets for a hook (GIT_DIR, GIT_INDEX_FILE, ...), which would point a command run in another folder at this repository. */
export function withoutGitEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
	return Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith("GIT_")));
}

const INSTALL_FILES = ["package.json", "cli/package.json", "www/package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"];

const makeRepoSoIgnoreRulesApply = (dir: string) =>
	spawnSync("git", ["init", "--quiet"], { cwd: dir, env: withoutGitEnv() });

export function exportIndex(root: string, dir: string): { installed: boolean } {
	fs.rmSync(dir, { recursive: true, force: true });
	fs.mkdirSync(dir, { recursive: true });
	const run = (args: string[]) => spawnSync("git", args, { cwd: root, encoding: "utf8" });
	const exported = run(["checkout-index", "--all", `--prefix=${dir}${path.sep}`]);
	if (exported.status !== 0) throw new Error(`git checkout-index failed: ${exported.stderr}`);
	makeRepoSoIgnoreRulesApply(dir);
	const same = run(["diff", "--quiet", "--", ...INSTALL_FILES]).status === 0;
	if (!same) return { installed: false };
	for (const modules of ["node_modules", "cli/node_modules", "www/node_modules"]) {
		if (fs.existsSync(path.join(root, modules)))
			// A junction needs no privilege on Windows (a directory symlink needs Developer Mode); elsewhere it is a symlink.
			fs.symlinkSync(path.join(root, modules), path.join(dir, modules), "junction");
	}
	return { installed: true };
}

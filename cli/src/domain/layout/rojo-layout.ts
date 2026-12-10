import fs from "node:fs";
import path from "node:path";
import { templateBase } from "../../base/template.ts";
import { replaceExact } from "../../base/text-edit.ts";
import type { Language } from "../add-ons/language.ts";
import type { AddOnChoices } from "../add-ons/questions.ts";
import { moveSources, rewriteImports, rewriteRootScripts } from "./sides-first.ts";
import { PATH_RULES, textEditsOf } from "./text.ts";

const rogenConfig = (dir: string) => path.join(dir, "default.rogen.json");

export function dropRogenConfig(dir: string) {
	fs.rmSync(rogenConfig(dir), { force: true });
}

type Tree = Record<string, unknown>;

/** A Rojo node with a `$path` deletes what it doesn't know unless it has `$ignoreUnknownInstances`. */
function projectFile(name: string, language: Language, tree: Tree): string {
	const at = (side: string) => (language === "typescript" ? `out/${side}` : `src/${side}`);
	const replicated = (tree.ReplicatedStorage ?? {}) as Tree;
	const server = (tree.ServerScriptService ?? {}) as Tree;
	const project = {
		name,
		tree: {
			...tree,
			ReplicatedStorage: { ...replicated, [language === "typescript" ? "shared" : "Shared"]: { $path: at("shared") } },
			ServerScriptService: { $path: at("server"), $ignoreUnknownInstances: true, ...server },
			StarterPlayer: {
				$className: "StarterPlayer",
				StarterPlayerScripts: {
					$className: "StarterPlayerScripts",
					$path: at("client"),
					$ignoreUnknownInstances: true,
				},
			},
		},
	};
	return `${JSON.stringify(project, undefined, "\t")}\n`;
}

function textFiles(dir: string): string[] {
	const skipped =
		/(^|\/)(node_modules|Packages|ServerPackages|DevPackages|world|\.git|\.luau-lsp|\.baseplate\/docs|\.baseplate\/tooling)(\/|$)/;
	return fs
		.readdirSync(dir, { recursive: true, withFileTypes: true })
		.flatMap((entry) => {
			if (!entry.isFile()) return [];
			return [path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join("/")];
		})
		.filter(
			(file) =>
				!skipped.test(file) &&
				/\.(md|mdc|json|toml|ts|tsx|luau|yml|yaml|code-snippets)$/.test(file) &&
				!/(^|\/)(mise\.lock|wally\.lock|pnpm-lock\.yaml|sourcemap\.json|agent-files\.json)$|\.project\.json$/.test(
					file,
				),
		);
}

function withoutRogen(settings: string): string {
	const text = settings
		.split("\n")
		.filter((line) => !/\brogen\b/.test(line))
		.join("\n");
	JSON.parse(text);
	return text;
}

export function rewritePaths(text: string): string {
	return PATH_RULES.reduce((out, [pattern, to]) => out.replace(pattern, to), text);
}

export function makeRojoLayout(dir: string, language: Language, name: string, choices: AddOnChoices) {
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
	const write = (file: string, text: string) => fs.writeFileSync(path.join(dir, file), text);

	const moves = moveSources(dir);
	rewriteRootScripts(dir, moves);
	if (language === "typescript") rewriteImports(dir, moves);

	const config = JSON.parse(fs.readFileSync(path.join(templateBase(language), "default.rogen.json"), "utf8")) as {
		tree: Tree;
	};
	write("default.project.json", projectFile(name, language, config.tree));

	for (const file of textFiles(dir)) {
		const text = read(file);
		const next = rewritePaths(text);
		if (next !== text) write(file, next);
	}
	const agents = read("AGENTS.md");
	const section = /\n*<!-- rogen -->[\s\S]*?<!-- \/rogen -->\n*/;
	if (!section.test(agents)) throw new Error("layout: AGENTS.md has no Rogen section to drop");
	write("AGENTS.md", agents.replace(section, "\n"));
	write(".claude/settings.json", withoutRogen(read(".claude/settings.json")));
	write(
		".gitignore",
		replaceExact(
			read(".gitignore"),
			"\n*.project.json\n",
			"\n*.project.json\n!/default.project.json\n",
			"layout: .gitignore",
		),
	);
	for (const { file, from, to, when } of textEditsOf(language)) {
		if (
			!Object.entries(when ?? {}).every(([question, values]) => values.split("|").includes(choices[question] ?? ""))
		) {
			continue;
		}
		write(file, replaceExact(read(file), from, to, `layout: ${file}`));
	}
}

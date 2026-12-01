import fs from "node:fs";
import path from "node:path";
import { templateBase } from "../../base/template.ts";
import { replaceExact } from "../../base/text-edit.ts";
import type { Language } from "../add-ons/language.ts";
import type { AddOnChoices } from "../add-ons/questions.ts";
import { moveSources, rewriteImports } from "./sides-first.ts";
import { PATH_RULES, textEditsOf } from "./text.ts";

/**
 * The starter in Rojo's standard layout, the side first: `src/server`, `src/client` and `src/shared`,
 * each mounted on its service, with the four layers inside, instead of Rogen's feature folders. A
 * hand-written `default.project.json` replaces the Rogen config, so nothing else writes it.
 *
 * Made by two steps around the kit: `dropRogenConfig` before it, so the kit's conditions see a
 * project nobody writes the project file of, and `makeRojoLayout` after the add-ons, which moves what
 * the starter and the add-ons put in `src/` and writes the project file from the template's Rogen
 * config, whose tree holds the packages.
 */

const rogenConfig = (dir: string) => path.join(dir, "default.rogen.json");

/** Removes the Rogen config, before the kit is written: the game's project file is written by hand. */
export function dropRogenConfig(dir: string) {
	fs.rmSync(rogenConfig(dir), { force: true });
}

type Tree = Record<string, unknown>;

/**
 * The code's project file. Each side folder is mounted on its service, with `$ignoreUnknownInstances`
 * so Rojo leaves alone the scripts a person keeps there in Studio: a node with a `$path` otherwise
 * deletes what it doesn't know. A roblox-ts game mounts the compiled folders, where Rogen did.
 */
function projectFile(name: string, language: Language, tree: Tree): string {
	const at = (side: string) => ({ optional: language === "typescript" ? `out/${side}` : `src/${side}` });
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

/** The text files of the game that an agent or a person reads, which mention where code goes. */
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

/** Claude Code's settings without the permissions to run Rogen. */
function withoutRogen(settings: string): string {
	const text = settings
		.split("\n")
		.filter((line) => !/\brogen\b/.test(line))
		.join("\n");
	JSON.parse(text);
	return text;
}

/** Rewrites the layered paths a text names to the side-first ones. */
export function rewritePaths(text: string): string {
	return PATH_RULES.reduce((out, [pattern, to]) => out.replace(pattern, to), text);
}

/**
 * Turns the starter in `dir`, with its add-ons, into the Rojo layout: moves the files, writes the
 * project file, and rewrites what the game's own text says about where code goes. Runs after the
 * add-ons, so what they put in `src/` moves too.
 */
export function makeRojoLayout(dir: string, language: Language, name: string, choices: AddOnChoices) {
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
	const write = (file: string, text: string) => fs.writeFileSync(path.join(dir, file), text);

	const moves = moveSources(dir);
	if (language === "typescript") rewriteImports(dir, moves);

	// What Rogen would have written besides the folders: the packages' mounts, which the config holds.
	const config = JSON.parse(fs.readFileSync(path.join(templateBase(language), "default.rogen.json"), "utf8")) as {
		tree: Tree;
	};
	write("default.project.json", projectFile(name, language, config.tree));

	for (const file of textFiles(dir)) {
		const text = read(file);
		const next = rewritePaths(text);
		if (next !== text) write(file, next);
	}
	// Rogen's own section of AGENTS.md, and its tools in the agent's permissions.
	const agents = read("AGENTS.md");
	const section = /\n*<!-- rogen -->[\s\S]*?<!-- \/rogen -->\n*/;
	if (!section.test(agents)) throw new Error("layout: AGENTS.md has no Rogen section to drop");
	write("AGENTS.md", agents.replace(section, "\n"));
	write(".claude/settings.json", withoutRogen(read(".claude/settings.json")));
	// The project file is written by hand here, so it is kept; the rest of the project files are generated.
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

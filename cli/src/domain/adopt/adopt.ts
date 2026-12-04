import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generatedProjects } from "../../../template/shared/.baseplate/tooling/lib/game.ts";
import { mergeJson, stringifyLike } from "../../base/json-text.ts";
import { templateBase, templateEmpty } from "../../base/template.ts";
import { CLASH_SUFFIX, type Files, readAgentFiles, writeBase } from "../agent-files/agent-files.ts";
import { type AgentTool, removeAgentTools } from "../agent-files/agent-tools.ts";
import { RECORD_FILE, readRecord, writeRecord } from "../game/origin.ts";
import { composeAgentsFile } from "../kit/agents.ts";
import { ownsBiome, withoutBiomePin } from "../kit/biome-pin.ts";
import { composeKit, copyTemplateFile, makeLink } from "../kit/compose.ts";
import { kitOf, type Model, modelOf } from "../kit/kit.ts";
import { kitMise } from "../kit/project-files.ts";
import { TASK_CONFIG } from "../kit/tasks.ts";
import type { ExistingProject, PackageManager } from "./detect.ts";

/** How much of Baseplate an existing project takes: the agent setup with the tools, or the tools alone. */
export type Adoption = "agents" | "tools";

/** A request to add Baseplate to the project in `dir`, from `create-baseplate adopt` or create's question. */
export interface AdoptRequest {
	dir: string;
	/** The saved place to start from, in a folder with several and no project file. */
	place?: string | undefined;
	adoption: Adoption;
	/** The coding agents to set the project up for; the ones installed here, else all, without it. */
	agents?: AgentTool[] | undefined;
	install: boolean;
	json: boolean;
}

/** The choices for a folder that already holds a Roblox project, as `create-baseplate` asks them. */
export const ADOPTION_CHOICES = [
	{
		value: "agents",
		label: "Add the agent setup to it",
		hint: "the tools, the check, AGENTS.md, the hooks, skills and Studio's MCP; your code stays as it is",
	},
	{ value: "tools", label: "Add the tools only", hint: "mise and the check, without agent files" },
	{ value: "new", label: "Create a new game in another folder" },
] as const;

export interface AdoptSpec {
	name: string;
	adoption: Adoption;
	/** The coding agents it has settings for. */
	agents: AgentTool[];
	/** The create-baseplate that adds it. */
	version: string;
}

/**
 * The place a project without a Rojo project file starts from: the one named, or the only one.
 * Undefined for a project with a project file.
 */
export function placeToAdopt(project: ExistingProject, named?: string): string | undefined {
	if (project.projectFile !== undefined) return undefined;
	if (named !== undefined) return project.places.includes(path.basename(named)) ? path.basename(named) : undefined;
	return project.places.length === 1 ? project.places[0] : undefined;
}

/** The project as adoption leaves it: a place's adoption writes default.project.json, mapping src/. */
export function asAdopted(project: ExistingProject, named?: string): ExistingProject {
	const place = placeToAdopt(project, named);
	return place === undefined
		? project
		: { ...project, projectFile: "default.project.json", sources: ["src"], fromPlace: place };
}

/** The version the template pins a GitHub tool at, such as Lune's. */
export function templatePin(repo: string): string | undefined {
	const mise = fs.readFileSync(path.join(templateBase("luau"), "mise.toml"), "utf8");
	for (const [key, value] of toolLines(mise)) {
		if (repoOf(key) === repo.toLowerCase()) return /"([^"]+)"/.exec(value)?.[1];
	}
	return undefined;
}

// Rojo's syncback, which makes a project from a place, came in Rojo 7.5.
const SYNCBACK_SINCE = [7, 5];

/** The Rojo the project's tool manager pins, when it pins one older than syncback. */
function rojoBeforeSyncback(project: ExistingProject): string | undefined {
	const pin = project.manager?.pins.find((one) => one.repo.toLowerCase() === "rojo-rbx/rojo");
	if (pin === undefined) return undefined;
	const [major = 0, minor = 0] = pin.version.split(".").map(Number);
	const [needMajor = 0, needMinor = 0] = SYNCBACK_SINCE;
	return major < needMajor || (major === needMajor && minor < needMinor) ? pin.version : undefined;
}

/** Why Baseplate can't be added to the project yet, if it can't. */
export function adoptionProblem(project: ExistingProject, named?: string, dir?: string): string | undefined {
	if (project.packageProblem !== undefined) return project.packageProblem;
	if (named !== undefined && project.projectFile !== undefined) {
		return `It has a Rojo project file already (${project.projectFile}), so there's no place to start from: leave out --place.`;
	}
	if (project.projectFile === undefined && project.places.length > 0) {
		if (project.language === "typescript") {
			return "It's a roblox-ts project without a Rojo project file. Add one (create-roblox-ts writes one: default.project.json), then add Baseplate.";
		}
		const inFolder =
			named === undefined || dir === undefined || path.dirname(path.resolve(dir, named)) === path.resolve(dir);
		if (named !== undefined && (!inFolder || !project.places.includes(path.basename(named)))) {
			return `It has no place ${named} in its folder; its places: ${project.places.join(", ")}.`;
		}
		if (placeToAdopt(project, named) === undefined) {
			return `It has several places (${project.places.join(", ")}) and no Rojo project file: name the one to start from, as in create-baseplate adopt <folder> --place ${project.places[0]}.`;
		}
		const old = rojoBeforeSyncback(project);
		if (old !== undefined) {
			return `${project.manager?.file} pins Rojo ${old}, and making a project from a place needs Rojo's syncback, which came in Rojo 7.5. Update the pin, then add Baseplate.`;
		}
		if (dir !== undefined && fs.existsSync(path.join(dir, "src"))) {
			return "It has a src folder already, where Baseplate would write the place's scripts. Move it aside, then add Baseplate.";
		}
	}
	if (project.language === "typescript" && !project.compiler) {
		return "It uses roblox-ts packages but package.json doesn't list roblox-ts, so the check would compile with whatever rbxtsc is installed. Add it as a dev dependency (`npm install -D roblox-ts`, or your package manager's), then add Baseplate.";
	}
	if (project.projectFile === undefined && project.places.length === 0) {
		return "It has no Rojo project file (*.project.json) and no saved place (*.rbxl) to make one from. Add either, then add Baseplate.";
	}
	// A mise.toml create-baseplate wrote, adding the tools before, is the one it may take the place of.
	if (project.mise && project.adopted === undefined) {
		return "It already has a mise.toml, which create-baseplate doesn't merge into yet. Move it aside, add Baseplate, then merge the two by hand.";
	}
	return undefined;
}

/** Installs the kit's own packages, in .baseplate/tooling, with the pinned pnpm whatever the project uses for its own. */
export const TOOLING_INSTALL = "pnpm install --dir .baseplate/tooling --frozen-lockfile";

/** The install, by package manager: what `mise run deps` and `install` run for a project that keeps its own. */
export const INSTALL: Record<PackageManager, { frozen: string; fresh: string }> = {
	pnpm: { frozen: "pnpm install --frozen-lockfile", fresh: "pnpm install" },
	npm: { frozen: "npm install --no-audit --no-fund", fresh: "npm install --no-audit --no-fund" },
	// Node's corepack runs the yarn that package.json's `packageManager` names.
	yarn: { frozen: "corepack yarn install", fresh: "corepack yarn install" },
	bun: { frozen: "bun install --frozen-lockfile", fresh: "bun install" },
};

/** The tool lines of a mise.toml's [tools] table: `key = value`, by key. */
function toolLines(mise: string): Map<string, string> {
	const lines = new Map<string, string>();
	let inTools = false;
	for (const line of mise.split("\n")) {
		if (/^\[.*\]$/.test(line.trim())) inTools = line.trim() === "[tools]";
		const match = inTools ? /^("[^"]+"|[\w-]+)\s*=\s*(.+)$/.exec(line) : null;
		if (match?.[1] !== undefined && match[2] !== undefined) lines.set(match[1], match[2]);
	}
	return lines;
}

const repoOf = (key: string) => /^"(?:github|aqua|ubi):([^"]+)"$/.exec(key)?.[1]?.toLowerCase();

const quoted = (items: string[]) => `[\n${items.map((item) => `\t${JSON.stringify(item)},`).join("\n")}\n]`;

/** Tasks the project's own package manager and compiler need in place of the kit's, written for its mise.toml. */
export function taskOverrides(model: Model, adoption: Adoption): string {
	// A roblox-ts project's packages are its own, installed by its own package manager; a Luau project's
	// Node packages, if it has any, are none of the kit's: its `deps` installs only the kit's.
	const manager = model.language === "typescript" ? model.packageManager : "pnpm";
	const compiles = model.compiler === "rbxtsc";
	const own = model.language === "typescript" ? [INSTALL[manager].frozen] : [];
	const tables: string[] = [];
	if (manager !== "pnpm") {
		tables.push(`[tasks.deps]
hide = true
quiet = true
description = "Make the tooling's node_modules and the project's match their lockfiles; instant when they already do, so every task runs on the locked packages"
run = ${quoted([`${TOOLING_INSTALL} --silent`, ...own.map((install) => `${install} --silent`)])}
`);
	}
	if (manager !== "pnpm" || adoption === "tools") {
		const steps = [TOOLING_INSTALL, ...own, "mise run generate"];
		if (adoption === "agents")
			steps.push("node .baseplate/tooling/scripts/setup.ts", "node .baseplate/tooling/scripts/agent-files.ts");
		tables.push(`[tasks.install]
description = "Install the packages, write the generated files${adoption === "agents" ? ", set up this clone (the commit hook, the editor's language server, Studio's MCP) and bring the agent files up to the create-baseplate version .baseplate/project.json pins" : ""}; safe to rerun"
run = ${quoted(steps)}
`);
	}
	if (compiles) {
		tables.push(`[tasks.compile]
hide = true
quiet = true
description = "Compile the TypeScript to Luau with rbxtsc, which type-checks it; the tasks that need the Luau depend on it"
depends = ["generate"]
run = "rbxtsc"
`);
	}
	return tables.join("\n");
}

/**
 * The project's mise.toml: the kit's tools the project qualifies for, with the tool manager's pins
 * in their place (in the template's form of a tool it also pins, such as selene from aqua) and the
 * manager's other tools besides, the package manager the project uses, and the tasks the project's
 * own package manager or compiler change. The version of a tool the manager pins wins over the kit's.
 */
export function miseToml(project: ExistingProject, model: Model, adoption: Adoption): string {
	const language = project.language;
	const template = toolLines(fs.readFileSync(path.join(templateBase(language), "mise.toml"), "utf8"));
	const byRepo = new Map(
		[...template].flatMap(([key, value]) => {
			const repo = repoOf(key);
			return repo === undefined ? [] : [[repo, { key, value }] as const];
		}),
	);
	let text = kitMise(language, kitOf(language), model);
	// A Biome of the project's own, in its node_modules, answers first; mise would download a second.
	if (project.node?.biome === true) text = withoutBiomePin(text);
	const node = project.node;
	// The package manager the project uses: pnpm at its version, or bun besides pnpm (npm and yarn come with Node).
	// pnpm is pinned whichever the project uses, since the kit's own packages install with it.
	const manager = model.language === "typescript" ? model.packageManager : "pnpm";
	if (node !== undefined || language === "typescript") {
		const pnpm = /^pnpm = .*$/m;
		if (manager === "pnpm") {
			if (node?.managerVersion !== undefined) text = text.replace(pnpm, `pnpm = "${node.managerVersion}"`);
		} else if (manager === "bun") {
			text = text.replace(pnpm, `$&\nbun = "${node?.managerVersion ?? "latest"}"`);
		}
	}
	const added: string[] = [];
	for (const pin of project.manager?.pins ?? []) {
		const repo = pin.repo.toLowerCase();
		const known = byRepo.get(repo);
		const key = known?.key ?? `"github:${pin.repo}"`;
		const value = known?.value.startsWith("{")
			? known.value.replace(/version\s*=\s*"[^"]*"/, `version = "${pin.version}"`)
			: `"${pin.version}"`;
		const line = new RegExp(`^${key.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*=.*$`, "m");
		if (line.test(text)) text = text.replace(line, `${key} = ${value}`);
		else added.push(`${key} = ${value}`);
	}
	if (added.length > 0) text = text.replace(/(\[tools\]\n(?:.*\n)*?)(\n\[)/, `$1${added.join("\n")}\n$2`);
	const imported =
		project.manager === undefined
			? ""
			: `# The pins from ${project.manager.file}, which mise installs here. Keep the two at the same\n# versions: the check fails when they differ.\n`;
	const overrides = taskOverrides(model, adoption);
	const body = text.replace(/\n+$/, "\n");
	return `${imported}${body}${overrides === "" ? "" : `\n${overrides}`}`;
}

/** The line of mise.toml that includes the kit's tasks, which a project's own mise.toml needs. */
export const hasTaskInclude = (mise: string) => mise.includes(TASK_CONFIG.split("\n")[2] ?? "");

/** The kit's files an adopted project takes, besides the tools alone: none of the agents' settings, hooks or skills. */
const TOOLS_ONLY = [/^\.baseplate\/tooling\//];

/**
 * Renders the kit the project in `dir` qualifies for into a new folder, which the caller removes:
 * the tooling, the hooks and settings of the agent tools, the skills and AGENTS.md, composed for the
 * project as it is now. `dir`'s package.json holds the `baseplate` block, which the conditions read.
 * Nothing in `dir` changes, so a file the project has is never overwritten here.
 */
export function renderKit(dir: string, spec: AdoptSpec, keepToolingTests = false): string {
	const language = modelOf(dir).language;
	const temp = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-adopt-"));
	try {
		const model = modelOf(dir);
		composeKit(dir, language, kitOf(language), { model, into: temp });
		if (!keepToolingTests) dropToolingTests(temp);
		if (spec.adoption === "agents") {
			composeAgentsFile(dir, language, spec.name, temp);
			removeAgentTools(temp, spec.agents);
		} else keepOnly(temp, TOOLS_ONLY);
		return temp;
	} catch (error) {
		fs.rmSync(temp, { recursive: true, force: true });
		throw error;
	}
}

/** Removes every file of `dir` that none of the patterns names, and the folders it leaves empty. */
function keepOnly(dir: string, keep: RegExp[]) {
	for (const file of fs.readdirSync(dir, { recursive: true, encoding: "utf8" })) {
		const relative = file.split(path.sep).join("/");
		const at = path.join(dir, file);
		const stat = fs.lstatSync(at, { throwIfNoEntry: false });
		if (stat !== undefined && !stat.isDirectory() && !keep.some((pattern) => pattern.test(relative))) {
			fs.rmSync(at, { force: true });
		}
	}
	for (const folder of fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).sort((a, b) => b.length - a.length)) {
		const at = path.join(dir, folder);
		if (fs.existsSync(at) && fs.statSync(at).isDirectory() && fs.readdirSync(at).length === 0) fs.rmdirSync(at);
	}
}

export interface Adopted {
	/** Files Baseplate added. */
	added: string[];
	/** What adoption changed in place in a file of the project's own, one line each. */
	edited: string[];
	/** Files the project had already, whose Baseplate version is beside them as `<file>.baseplate-new`. */
	clashes: string[];
	/** What the user should know besides: a file of theirs the kit couldn't go beside, a config adopt couldn't read. */
	notes: string[];
	/** The agent files as the kit wrote them, which `adoptAgents` records as the base of later syncs. */
	base?: Files;
}

/** The tsconfig an `extends` names, from the file that names it: a relative path, or a package (as TypeScript finds one). */
function extendedConfig(from: string, spec: string): string | undefined {
	const withJson = (at: string) =>
		[at, `${at}.json`, path.join(at, "tsconfig.json")].find((one) =>
			fs.statSync(one, { throwIfNoEntry: false })?.isFile(),
		);
	if (spec.startsWith(".") || path.isAbsolute(spec)) return withJson(path.resolve(path.dirname(from), spec));
	for (let dir = path.dirname(from); ; dir = path.dirname(dir)) {
		const at = path.join(dir, "node_modules", spec);
		const field = (() => {
			try {
				return (JSON.parse(fs.readFileSync(path.join(at, "package.json"), "utf8")) as { tsconfig?: string }).tsconfig;
			} catch {
				return undefined;
			}
		})();
		const found = (field === undefined ? undefined : withJson(path.join(at, field))) ?? withJson(at);
		if (found !== undefined) return found;
		if (path.dirname(dir) === dir) return undefined;
	}
}

/**
 * Whether the tsconfig, or one it extends, sets `include` or `files`; and the configs it extends that couldn't
 * be found, which might.
 */
function limitsFiles(file: string, seen = new Set<string>()): { limited: boolean; missing: string[] } {
	if (seen.has(file)) return { limited: false, missing: [] };
	seen.add(file);
	const text = fs.readFileSync(file, "utf8");
	if (/"(include|files)"\s*:/.test(text)) return { limited: true, missing: [] };
	const extended = /"extends"\s*:\s*(\[[^\]]*\]|"[^"]*")/.exec(text)?.[1];
	const specs = extended === undefined ? [] : [...extended.matchAll(/"([^"]*)"/g)].map((match) => match[1] ?? "");
	const missing: string[] = [];
	for (const spec of specs) {
		const config = extendedConfig(file, spec);
		if (config === undefined) {
			missing.push(spec);
			continue;
		}
		const inner = limitsFiles(config, seen);
		if (inner.limited) return { limited: true, missing: [] };
		missing.push(...inner.missing);
	}
	return { limited: false, missing };
}

/**
 * Gives a tsconfig.json that limits no files, itself or through `extends`, an `include` of its `rootDir`
 * (else `src`), inserted as text so the file's comments stay. Returns whether it changed, and the configs it
 * extends that it couldn't read (an uninstalled package's), in which case it leaves the file alone.
 */
export function limitTsconfig(dir: string): { changed: boolean; missing: string[] } {
	const file = path.join(dir, "tsconfig.json");
	if (!fs.existsSync(file)) return { changed: false, missing: [] };
	const { limited, missing } = limitsFiles(file);
	if (limited || missing.length > 0) return { changed: false, missing };
	const text = fs.readFileSync(file, "utf8");
	const root = /"rootDir"\s*:\s*"([^"]+)"/.exec(text)?.[1] ?? "src";
	const open = text.indexOf("{");
	if (open === -1) return { changed: false, missing: [] };
	const indent = /^([ \t]+)"/m.exec(text)?.[1] ?? "\t";
	const eol = text.includes("\r\n") ? "\r\n" : "\n";
	fs.writeFileSync(
		file,
		`${text.slice(0, open + 1)}${eol}${indent}"include": [${JSON.stringify(root)}],${text.slice(open + 1)}`,
	);
	return { changed: true, missing: [] };
}

/**
 * The check's luau-lsp reads the editor's settings and a `.luaurc`; where the project has none, it gets the
 * template's settings and Luau's default mode, not strict, which the project can raise. Returns the files written.
 */
export function ensureEditorFiles(dir: string, language: string): string[] {
	const written: string[] = [];
	if (!fs.existsSync(path.join(dir, ".vscode", "settings.json"))) {
		copyTemplateFile(templateEmpty(language), dir, ".vscode/settings.json");
		// The sourcemap is written from the project's generated game file, named apart from its own.
		const settings = path.join(dir, ".vscode", "settings.json");
		fs.writeFileSync(
			settings,
			fs.readFileSync(settings, "utf8").replace('"default.project.json"', `"${generatedProjects(true).game}"`),
		);
		// The shim finds the Biome mise pins, which a project with its own doesn't have.
		if (ownsBiome(dir)) {
			fs.writeFileSync(
				settings,
				fs.readFileSync(settings, "utf8").replace(/\t"biome\.lsp\.bin": \{[\s\S]*?\n\t\},\n/, ""),
			);
		}
		written.push(".vscode/settings.json");
	}
	if (!fs.existsSync(path.join(dir, ".luaurc"))) {
		fs.writeFileSync(path.join(dir, ".luaurc"), '{\n\t"languageMode": "nonstrict"\n}\n');
		written.push(".luaurc");
	}
	return written;
}

/** The agent tools' settings files, which Baseplate merges its hooks and permissions into rather than set beside. */
const SETTINGS_FILES = [
	".claude/settings.json",
	".codex/hooks.json",
	".cursor/hooks.json",
	".gemini/settings.json",
	".github/hooks/checks.json",
];

/**
 * The user's settings file with Baseplate's hooks and permissions added to it: their keys and values stay,
 * and Baseplate's entries follow theirs. Undefined when the file isn't plain JSON.
 */
function mergedSettings(ours: string, theirs: string): { text: string; added: string } | undefined {
	let mine: unknown;
	let kit: unknown;
	try {
		mine = JSON.parse(ours);
		kit = JSON.parse(theirs);
	} catch {
		return undefined;
	}
	const merged = mergeJson(mine, kit);
	if (JSON.stringify(merged) === JSON.stringify(mine)) return { text: ours, added: "" };
	const grew = (key: string) => {
		const [before, after] = [(mine as Record<string, unknown>)[key], (merged as Record<string, unknown>)[key]];
		if (typeof after !== "object" || after === null) return [];
		return Object.keys(after).filter(
			(name) =>
				JSON.stringify((before as Record<string, unknown> | undefined)?.[name]) !==
				JSON.stringify((after as Record<string, unknown>)[name]),
		);
	};
	const parts = Object.keys(merged as object)
		.filter(
			(key) =>
				JSON.stringify((mine as Record<string, unknown>)[key]) !==
				JSON.stringify((merged as Record<string, unknown>)[key]),
		)
		.map((key) => {
			const names = grew(key);
			return names.length > 0 ? `${key} (${names.join(", ")})` : key;
		});
	return { text: stringifyLike(merged, ours), added: parts.join("; ") };
}

/** Whether `file` is a symbolic link, or sits under one. */
const isLink = (file: string) => fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink() === true;

/** Writes the file to `relative` in `dir`, or, where the project has one that differs, beside it as `<file>.baseplate-new`. */
function place(
	dir: string,
	relative: string,
	write: (to: string) => void,
	same: (to: string) => boolean,
	into: Adopted,
) {
	const to = path.join(dir, relative);
	fs.mkdirSync(path.dirname(to), { recursive: true });
	if (fs.lstatSync(to, { throwIfNoEntry: false }) === undefined) {
		write(to);
		into.added.push(relative);
	} else if (!same(to)) {
		write(to + CLASH_SUFFIX);
		into.clashes.push(relative);
	}
}

/**
 * The first half of adding Baseplate to the project in `dir`, before its tools are installed: the record
 * (`.baseplate/project.json`) and mise.toml, or its Baseplate version beside the project's own. The
 * project's package.json and lockfile stay as they are: the kit's npm packages are in `.baseplate/tooling`. The kit's files come in `adoptKit`,
 * which reads the project as it is then: a project made from a place has no project file yet.
 */
export function adoptTools(dir: string, project: ExistingProject, spec: AdoptSpec): Adopted {
	const problem = adoptionProblem(project);
	if (problem !== undefined) throw new Error(problem);
	const result: Adopted = { added: [], edited: [], clashes: [], notes: [] };
	writeAdoption(dir, project, spec);
	result.added.push(RECORD_FILE);
	const model = modelOf(dir);
	if (model.compiler === "rbxtsc") {
		const tsconfig = limitTsconfig(dir);
		if (tsconfig.changed) {
			result.edited.push(
				'tsconfig.json: added "include": ["src"], since without it rbxtsc compiles the kit\'s TypeScript (rbx-forge.config.ts, .baseplate/tooling) too',
			);
		}
		if (tsconfig.missing.length > 0) {
			result.notes.push(
				`tsconfig.json extends ${tsconfig.missing.join(", ")}, which isn't installed, so adopt can't tell whether it limits \`include\`. Without one, rbxtsc compiles the kit's TypeScript (rbx-forge.config.ts, .baseplate/tooling) too: add "include": ["src"] if the compile fails on them.`,
			);
		}
	}
	result.added.push(...ensureEditorFiles(dir, project.language));
	const mise = miseToml(project, model, spec.adoption);
	place(
		dir,
		"mise.toml",
		(to) => fs.writeFileSync(to, mise),
		(to) => fs.readFileSync(to, "utf8") === mise,
		result,
	);
	return result;
}

/** The kit's file Baseplate writes last, after the check has said which steps the project fails: AGENTS.md names them. */
const COMPOSED_LAST = "AGENTS.md";

/**
 * The second half: the kit's files, where the project has none; its version beside a file it has
 * (`<file>.baseplate-new`, to merge by hand); the hooks and permissions of the agent tools merged into
 * the settings files the project has; the generated and build folders ignored. Everything but AGENTS.md,
 * which `adoptAgents` composes once the baseline has run.
 */
export function adoptKit(dir: string, spec: AdoptSpec, result: Adopted): Adopted {
	const temp = renderKit(dir, spec);
	try {
		const linked: string[] = [];
		for (const file of fs.readdirSync(temp, { recursive: true, encoding: "utf8" }).sort()) {
			const from = path.join(temp, file);
			const relative = file.split(path.sep).join("/");
			if (linked.some((folder) => relative.startsWith(`${folder}/`))) continue;
			const stat = fs.lstatSync(from);
			if (stat.isSymbolicLink()) {
				linked.push(relative);
				placeLink(dir, relative, fs.readlinkSync(from), result);
				continue;
			}
			if (!stat.isFile() || (spec.adoption === "agents" && relative === COMPOSED_LAST)) continue;
			const to = path.join(dir, relative);
			const had = fs.existsSync(to);
			if (had && SETTINGS_FILES.includes(relative)) {
				const merged = mergedSettings(fs.readFileSync(to, "utf8"), fs.readFileSync(from, "utf8"));
				if (merged !== undefined) {
					if (merged.added !== "") {
						fs.writeFileSync(to, merged.text);
						result.edited.push(
							`${relative}: added Baseplate's ${merged.added} after your own entries; everything of yours is as it was`,
						);
					}
					continue;
				}
				result.notes.push(
					`${relative} isn't plain JSON, so Baseplate's version is beside it as ${relative}${CLASH_SUFFIX} and its hooks aren't active yet: merge its "hooks" and "permissions" into your file.`,
				);
			}
			place(
				dir,
				relative,
				(at) => {
					fs.copyFileSync(from, at);
					fs.chmodSync(at, stat.mode);
				},
				(at) => fs.readFileSync(at, "utf8") === fs.readFileSync(from, "utf8"),
				result,
			);
		}
		if (spec.adoption === "agents") result.base = readAgentFiles(temp).files;
	} finally {
		fs.rmSync(temp, { recursive: true, force: true });
	}
	const hadIgnore = fs.existsSync(path.join(dir, ".gitignore"));
	const ignored = ignoreGenerated(dir, modelOf(dir).language);
	if (ignored.length > 0 && !hadIgnore) result.added.push(".gitignore");
	else if (ignored.length > 0)
		result.edited.push(`.gitignore: added ${ignored.join(", ")}, which the kit's tasks write`);
	return finished(result);
}

/** A symbolic link of the kit (`.claude/skills`), made where the project has nothing of that name. */
function placeLink(dir: string, relative: string, target: string, into: Adopted) {
	const to = path.join(dir, relative);
	const there = fs.lstatSync(to, { throwIfNoEntry: false });
	if (there === undefined) {
		makeLink(to, target);
		into.added.push(relative);
	} else if (!there.isSymbolicLink() || fs.readlinkSync(to) !== target) {
		into.notes.push(
			`${relative} is yours, so Baseplate's skills in ${path.posix.normalize(path.posix.join(path.posix.dirname(relative), target))}/ aren't linked into it: link or copy them there, or point your agent tool at that folder.`,
		);
	}
}

const finished = (result: Adopted): Adopted => ({
	...result,
	added: [...new Set(result.added)].sort(),
	clashes: [...new Set(result.clashes)].sort(),
});

/**
 * The third step, after the baseline: AGENTS.md composed for the project as the check now sees it (it names
 * the steps turned off), beside the project's own where it has one, and the record of the agent files
 * `create-baseplate sync` merges against.
 */
export function adoptAgents(dir: string, spec: AdoptSpec, result: Adopted): Adopted {
	if (spec.adoption !== "agents") return finished(result);
	const temp = renderKit(dir, spec);
	try {
		const from = path.join(temp, COMPOSED_LAST);
		place(
			dir,
			COMPOSED_LAST,
			(to) => fs.copyFileSync(from, to),
			(to) => fs.readFileSync(to, "utf8") === fs.readFileSync(from, "utf8"),
			result,
		);
		const kit = readAgentFiles(temp).files;
		writeBase(dir, {
			version: spec.version,
			files: { ...result.base, ...(kit[COMPOSED_LAST] === undefined ? {} : { [COMPOSED_LAST]: kit[COMPOSED_LAST] }) },
		});
	} finally {
		fs.rmSync(temp, { recursive: true, force: true });
	}
	return finished(result);
}

/** The lines of the empty project's .gitignore that name what the kit and its tools write; the Wally folders are the project's own. */
function ignoredByKit(language: string): string[] {
	const folder = templateEmpty(language);
	const file = [".gitignore", "_gitignore"].map((name) => path.join(folder, name)).find((at) => fs.existsSync(at));
	const lines = file === undefined ? [] : fs.readFileSync(file, "utf8").split(/\r?\n/);
	const generated = generatedProjects(true);
	return lines
		.filter((line) => line.trim() !== "" && !line.startsWith("#") && !/^\/(Server|Dev)?Packages$/.test(line))
		.map((line) =>
			line === "game.project.json" ? generated.game : line === "test.project.json" ? generated.test : line,
		);
}

/** A .gitignore line as git compares them: without the slashes that anchor it or mark a folder. */
const normalized = (line: string) => {
	const negated = line.startsWith("!");
	const rest = (negated ? line.slice(1) : line)
		.trim()
		.replace(/^(\*\*\/|\/)/, "")
		.replace(/\/$/, "");
	return `${negated ? "!" : ""}${rest}`;
};

/**
 * Adds to the project's .gitignore what the kit's tasks write and the project doesn't ignore yet
 * (compared without the slashes that anchor a line or mark a folder), never a file the project has as
 * its own project file. Returns the lines it added.
 */
export function ignoreGenerated(dir: string, language: string): string[] {
	const file = path.join(dir, ".gitignore");
	const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
	const have = new Set(text.split(/\r?\n/).map(normalized));
	const missing = ignoredByKit(language).filter(
		(line) =>
			!have.has(normalized(line)) &&
			// A project file of the project's own is never ignored.
			!(/\.project\.json$/.test(line) && fs.existsSync(path.join(dir, normalized(line)))),
	);
	if (missing.length === 0) return [];
	const eol = text.includes("\r\n") ? "\r\n" : "\n";
	const head = text === "" || text.endsWith("\n") ? "" : eol;
	fs.writeFileSync(
		file,
		`${text}${head}${text === "" ? "" : eol}# Written by Baseplate's tasks${eol}${missing.join(eol)}${eol}`,
	);
	return missing;
}

/** Records in .baseplate/project.json which create-baseplate added itself, how much of it, and for which agent tools. */
function writeAdoption(dir: string, project: ExistingProject, spec: AdoptSpec) {
	// A rerun keeps what the project set there, such as the steps its check turns off.
	const kept = readRecord(dir)?.record ?? {};
	writeRecord(dir, {
		...kept,
		// `create-baseplate sync` names the project from here.
		name: spec.name,
		version: spec.version,
		language: project.language,
		adopted: spec.adoption,
		agents: spec.agents,
		// The place the project was made from, which Studio keeps the world in.
		...(project.fromPlace === undefined ? {} : { place: project.fromPlace }),
	});
}

/** The template's tests of its own tooling stay out of a project: they test Baseplate's code, not the project's. */
function dropToolingTests(dir: string) {
	for (const folder of [".baseplate/tooling/hooks", ".baseplate/tooling/lib", ".baseplate/tooling/scripts"]) {
		for (const file of fs.readdirSync(path.join(dir, folder))) {
			if (file.endsWith(".test.ts")) fs.rmSync(path.join(dir, folder, file));
		}
	}
}

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PackageManager } from "../../../template/shared/.baseplate/tooling/lib/game.ts";
import { generatedProjects } from "../../../template/shared/.baseplate/tooling/lib/game.ts";
import { cliCommand } from "../../base/cli-command.ts";
import { readIfThere } from "../../base/files.ts";
import { mergeJson, stringifyLike } from "../../base/json-text.ts";
import { readJsonc } from "../../base/jsonc.ts";
import { templateBase, templateEmpty, templateFile } from "../../base/template.ts";
import { CLASH_SUFFIX, type Files, readAgentFiles, readBase, writeBase } from "../agent-files/agent-files.ts";
import { type AgentTool, removeAgentTools } from "../agent-files/agent-tools.ts";
import { committedText } from "../game/git.ts";
import { RECORD_FILE, readRecord, writeRecord } from "../game/origin.ts";
import { composeAgentsFile } from "../kit/agents.ts";
import { ownsBiome, withoutBiomePin } from "../kit/biome-pin.ts";
import { composeKit, dropToolingTests, makeLink } from "../kit/compose.ts";
import { kitOf, type Model, modelOf } from "../kit/kit.ts";
import { addTools, readTools, replaceToolValue } from "../kit/mise-file.ts";
import { kitMise } from "../kit/project-files.ts";
import type { ExistingProject } from "./detect.ts";

export type Adoption = "agents" | "tools";

export interface AdoptRequest {
	dir: string;
	place?: string | undefined;
	adoption: Adoption;
	agents?: AgentTool[] | undefined;
	install: boolean;
	json: boolean;
}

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
	agents: AgentTool[];
	version: string;
}

export function placeToAdopt(project: ExistingProject, named?: string): string | undefined {
	if (project.projectFile !== undefined) return undefined;
	if (named !== undefined) return project.places.includes(path.basename(named)) ? path.basename(named) : undefined;
	return project.places.length === 1 ? project.places[0] : undefined;
}

export function asAdopted(project: ExistingProject, named?: string): ExistingProject {
	const place = placeToAdopt(project, named);
	return place === undefined ? project : { ...project, projectFile: "default.project.json", fromPlace: place };
}

export function templatePin(repo: string): string | undefined {
	const mise = fs.readFileSync(path.join(templateBase("luau"), "mise.toml"), "utf8");
	return readTools(mise).find((tool) => repoOf(tool.key) === repo.toLowerCase())?.version;
}

const SYNCBACK_SINCE = [7, 7];

function rojoBeforeSyncback(project: ExistingProject): string | undefined {
	const pin = project.manager?.pins.find((one) => one.repo.toLowerCase() === "rojo-rbx/rojo");
	if (pin === undefined) return undefined;
	const [major = 0, minor = 0] = pin.version.split(".").map(Number);
	const [needMajor = 0, needMinor = 0] = SYNCBACK_SINCE;
	return major < needMajor || (major === needMajor && minor < needMinor) ? pin.version : undefined;
}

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
			return `It has several places (${project.places.join(", ")}) and no Rojo project file: name the one to start from, as in ${cliCommand(`adopt <folder> --place ${project.places[0]}`)}.`;
		}
		const old = rojoBeforeSyncback(project);
		if (old !== undefined) {
			return `${project.manager?.file} pins Rojo ${old}, and making a project from a place needs Rojo's syncback, which came in Rojo 7.7. Update the pin, then add Baseplate.`;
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
	if (project.mise && project.adopted === undefined) {
		return "It already has a mise.toml, which create-baseplate doesn't merge into yet. Move it aside, add Baseplate, then merge the two by hand.";
	}
	return undefined;
}

const TOOLING_INSTALL = "pnpm install --dir .baseplate/tooling --frozen-lockfile";

export const INSTALL: Record<PackageManager, { frozen: string; fresh: string }> = {
	pnpm: { frozen: "pnpm install --frozen-lockfile", fresh: "pnpm install" },
	npm: { frozen: "npm install --no-audit --no-fund", fresh: "npm install --no-audit --no-fund" },
	// Node's corepack runs the yarn that package.json's `packageManager` names.
	yarn: { frozen: "corepack yarn install", fresh: "corepack yarn install" },
	bun: { frozen: "bun install --frozen-lockfile", fresh: "bun install" },
};

const repoOf = (key: string) => /^"(?:github|aqua|ubi):([^"]+)"$/.exec(key)?.[1]?.toLowerCase();

const quoted = (items: string[]) => `[\n${items.map((item) => `\t${JSON.stringify(item)},`).join("\n")}\n]`;

function taskOverrides(model: Model, adoption: Adoption): string {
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

function miseToml(project: ExistingProject, model: Model, adoption: Adoption): string {
	const language = project.language;
	const template = readTools(fs.readFileSync(path.join(templateBase(language), "mise.toml"), "utf8"));
	const byRepo = new Map(
		template.flatMap((tool) => {
			const repo = repoOf(tool.key);
			return repo === undefined ? [] : [[repo, tool] as const];
		}),
	);
	let text = kitMise(language, kitOf(language), model);
	if (project.node?.biome === true) text = withoutBiomePin(text);
	const node = project.node;
	// npm and yarn come with Node.
	const manager = model.language === "typescript" ? model.packageManager : "pnpm";
	// The pnpm in package.json's packageManager stays the project's: a newer pnpm runs that one there.
	if (manager === "bun") text = text.replace(/^pnpm = .*$/m, `$&\nbun = "${node?.managerVersion ?? "latest"}"`);
	const added: string[] = [];
	for (const pin of project.manager?.pins ?? []) {
		const repo = pin.repo.toLowerCase();
		const known = byRepo.get(repo);
		const key = known?.key ?? `"github:${pin.repo}"`;
		const name = known?.name ?? `github:${pin.repo}`;
		const value = known?.value.startsWith("{")
			? known.value.replace(/version\s*=\s*"[^"]*"/, `version = "${pin.version}"`)
			: `"${pin.version}"`;
		if (readTools(text).some((tool) => tool.name === name)) text = replaceToolValue(text, name, () => value);
		else added.push(`${key} = ${value}`);
	}
	if (added.length > 0) text = addTools(text, `${added.join("\n")}\n`);
	const imported =
		project.manager === undefined
			? ""
			: `# The pins from ${project.manager.file}, which mise installs here. Keep the two at the same\n# versions: the check fails when they differ.\n`;
	const overrides = taskOverrides(model, adoption);
	const body = text.replace(/\n+$/, "\n");
	return `${imported}${body}${overrides === "" ? "" : `\n${overrides}`}`;
}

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
		} else {
			for (const [folder, only] of [
				[temp, ".baseplate"],
				[path.join(temp, ".baseplate"), "tooling"],
			] as const) {
				for (const entry of fs.readdirSync(folder)) {
					if (entry !== only) fs.rmSync(path.join(folder, entry), { recursive: true });
				}
			}
		}
		return temp;
	} catch (error) {
		fs.rmSync(temp, { recursive: true, force: true });
		throw error;
	}
}

export interface Adopted {
	added: string[];
	edited: string[];
	clashes: string[];
	notes: string[];
	/** What was there already just as Baseplate writes it, as after an adoption that didn't finish. */
	kept: string[];
	/** Baseplate's files, or files it edits, that hold changes of the project's too. */
	mixed: string[];
	base?: Files;
}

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

function limitsFiles(file: string, text: string, seen = new Set<string>()): { limited: boolean; missing: string[] } {
	if (seen.has(file)) return { limited: false, missing: [] };
	seen.add(file);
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
		const inner = limitsFiles(config, fs.readFileSync(config, "utf8"), seen);
		if (inner.limited) return { limited: true, missing: [] };
		missing.push(...inner.missing);
	}
	return { limited: false, missing };
}

/** The tsconfig with an `include`, where nothing limits what it compiles; `missing` is what it extends that isn't there. */
export function limitTsconfig(file: string, text: string): { text: string; missing: string[] } {
	const { limited, missing } = limitsFiles(file, text);
	if (limited || missing.length > 0) return { text, missing };
	const root = /"rootDir"\s*:\s*"([^"]+)"/.exec(text)?.[1] ?? "src";
	return { text: withFirstProperty(text, `"include": [${JSON.stringify(root)}]`), missing };
}

/** Edits the text, since a tsconfig may hold comments, which parsing it as JSON would lose. */
function withFirstProperty(text: string, property: string): string {
	const config = readJsonc(text);
	if (config === undefined) return text;
	const indent = /^([ \t]+)"/m.exec(text)?.[1] ?? "\t";
	const eol = text.includes("\r\n") ? "\r\n" : "\n";
	const rest = text.slice(config.open + 1);
	const end = config.keys.size === 0 ? (rest.startsWith("}") ? eol : "") : ",";
	return `${text.slice(0, config.open + 1)}${eol}${indent}${property}${end}${rest}`;
}

const TOOLING_REFERENCE = '{ "path": ".baseplate/tooling" }';

/**
 * The editor checks a .ts file with the tsconfig that includes it, which for rbx-forge.config.ts is
 * the tooling's: without a reference to it, the file shows errors.
 */
function referenceTooling(text: string): string {
	const at = readJsonc(text)?.keys.get("references");
	if (at === undefined) return withFirstProperty(text, `"references": [${TOOLING_REFERENCE}]`);
	const list = /^\[(\s*)([^\]]*)\]/.exec(text.slice(at));
	if (list === null || list[2]?.includes(".baseplate/tooling")) return text;
	const comma = list[2] === "" ? "" : `,${list[1] || " "}`;
	const inside = at + 1 + (list[1]?.length ?? 0);
	return `${text.slice(0, inside)}${TOOLING_REFERENCE}${comma}${text.slice(inside)}`;
}

function ensureEditorFiles(dir: string, language: string, into: Adopted) {
	const settings = fs
		.readFileSync(templateFile(templateEmpty(language), ".vscode/settings.json"), "utf8")
		.replace('"default.project.json"', `"${generatedProjects(true).game}"`);
	const files = {
		".vscode/settings.json": ownsBiome(dir)
			? settings.replace(/\t"biome\.lsp\.bin": \{[\s\S]*?\n\t\},\n/, "")
			: settings,
		".luaurc": '{\n\t"languageMode": "nonstrict"\n}\n',
	};
	for (const [file, text] of Object.entries(files)) {
		const at = path.join(dir, file);
		if (fs.existsSync(at)) {
			if (fs.readFileSync(at, "utf8") === text) into.kept.push(file);
			continue;
		}
		fs.mkdirSync(path.dirname(at), { recursive: true });
		fs.writeFileSync(at, text);
		into.added.push(file);
	}
}

/** Whether a file Baseplate edits holds its edit alone since the last commit, or changes of the project's too. */
function tellEdit(dir: string, file: string, edit: (text: string) => string, into: Adopted) {
	const lines = (text = "") => text.replaceAll("\r\n", "\n");
	const before = committedText(dir, file);
	const ours = edit(before ?? "");
	if (lines(readIfThere(path.join(dir, file))) === lines(ours)) into.kept.push(file);
	else if (before === undefined || ours !== before) into.mixed.push(file);
}

const SETTINGS_FILES = [
	".claude/settings.json",
	".codex/hooks.json",
	".cursor/hooks.json",
	".gemini/settings.json",
	".github/hooks/checks.json",
];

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

/** What an adoption that didn't finish wrote for a file, and whether the project has been given this text before. */
interface Before {
	text?: string | undefined;
	handled: boolean;
}

function place(
	dir: string,
	relative: string,
	write: (to: string) => void,
	same: (to: string) => boolean,
	into: Adopted,
	before: Before,
) {
	const to = path.join(dir, relative);
	fs.mkdirSync(path.dirname(to), { recursive: true });
	const there = fs.lstatSync(to, { throwIfNoEntry: false }) !== undefined;
	if (there && same(to)) into.kept.push(relative);
	else if (!there || relative.startsWith(".baseplate/") || fs.readFileSync(to, "utf8") === before.text) {
		write(to);
		into.added.push(relative);
		if (there) into.kept.push(relative);
	} else {
		const beside = to + CLASH_SUFFIX;
		const waiting = readIfThere(beside);
		// One that is gone was merged, and one that changed is being merged.
		if (waiting === undefined ? !before.handled : waiting === before.text) write(beside);
		if (!fs.existsSync(beside)) into.mixed.push(relative);
		else {
			into.clashes.push(relative);
			(same(beside) ? into.kept : into.mixed).push(relative + CLASH_SUFFIX);
		}
	}
}

export function adoptTools(dir: string, project: ExistingProject, spec: AdoptSpec): Adopted {
	const problem = adoptionProblem(project);
	if (problem !== undefined) throw new Error(problem);
	const result: Adopted = { added: [], edited: [], clashes: [], notes: [], kept: [], mixed: [] };
	const record = readRecord(dir);
	writeAdoption(dir, project, spec);
	result.added.push(RECORD_FILE);
	const model = modelOf(dir);
	if (model.compiler === "rbxtsc") {
		const file = path.join(dir, "tsconfig.json");
		const text = readIfThere(file);
		const tsconfig = text === undefined ? { text, missing: [] } : limitTsconfig(file, text);
		if (tsconfig.text !== undefined) {
			if (tsconfig.text !== text) {
				result.edited.push(
					'tsconfig.json: added "include": ["src"], since without it rbxtsc compiles the kit\'s TypeScript (rbx-forge.config.ts, .baseplate/tooling) too',
				);
			}
			const referenced = referenceTooling(tsconfig.text);
			if (referenced !== tsconfig.text) {
				result.edited.push(
					"tsconfig.json: added a reference to .baseplate/tooling, so the editor knows how to check rbx-forge.config.ts",
				);
			}
			if (referenced !== text) fs.writeFileSync(file, referenced);
			tellEdit(dir, "tsconfig.json", (before) => referenceTooling(limitTsconfig(file, before).text), result);
		}
		if (tsconfig.missing.length > 0) {
			result.notes.push(
				`tsconfig.json extends ${tsconfig.missing.join(", ")}, which isn't installed, so adopt can't tell whether it limits \`include\`. Without one, rbxtsc compiles the kit's TypeScript (rbx-forge.config.ts, .baseplate/tooling) too: add "include": ["src"] if the compile fails on them.`,
			);
		}
	}
	ensureEditorFiles(dir, project.language, result);
	// A project without a lockfile gets npm's, which the model, read before the install, can't know yet.
	const packageManager = project.node?.manager ?? model.packageManager;
	const mise = miseToml(project, { ...model, packageManager }, spec.adoption);
	place(
		dir,
		"mise.toml",
		(to) => fs.writeFileSync(to, mise),
		(to) => fs.readFileSync(to, "utf8") === mise,
		result,
		{ handled: record?.version === spec.version && record.adopted === spec.adoption },
	);
	if (result.clashes.includes("mise.toml") && (record?.adopted === "agents" || record?.adopted === "tools")) {
		const written = miseToml(project, { ...model, packageManager }, record.adopted);
		const untouched = fs.readFileSync(path.join(dir, "mise.toml"), "utf8") === written;
		(untouched ? result.kept : result.mixed).push("mise.toml");
	}
	return result;
}

const COMPOSED_LAST = "AGENTS.md";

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
					const kit = fs.readFileSync(from, "utf8");
					const edit = (text: string) => (text === "" ? kit : (mergedSettings(text, kit)?.text ?? text));
					if (merged.added !== "") {
						fs.writeFileSync(to, merged.text);
						result.edited.push(
							`${relative}: added Baseplate's ${merged.added} after your own entries; everything of yours is as it was`,
						);
					}
					tellEdit(dir, relative, edit, result);
					continue;
				}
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
				beforeOf(dir, relative, spec.version, from),
			);
			if (SETTINGS_FILES.includes(relative) && result.clashes.includes(relative))
				result.notes.push(
					`${relative} isn't plain JSON, so Baseplate's version is beside it as ${relative}${CLASH_SUFFIX} and its hooks aren't active yet: merge its "hooks" and "permissions" into your file.`,
				);
		}
		if (spec.adoption === "agents") result.base = readAgentFiles(temp, kitOf(modelOf(dir).language)).files;
	} finally {
		fs.rmSync(temp, { recursive: true, force: true });
	}
	const { language } = modelOf(dir);
	const hadIgnore = fs.existsSync(path.join(dir, ".gitignore"));
	const ignored = ignoreGenerated(dir, language);
	// The first run may have generated the project files, which only make a line unneeded where they are the project's.
	const own = (project: string) => committedText(dir, project) !== undefined;
	tellEdit(dir, ".gitignore", (text) => withIgnored(text, language, own).text, result);
	if (ignored.length > 0 && !hadIgnore) result.added.push(".gitignore");
	else if (ignored.length > 0)
		result.edited.push(`.gitignore: added ${ignored.join(", ")}, which the kit's tasks write`);
	return finished(result);
}

function placeLink(dir: string, relative: string, target: string, into: Adopted) {
	const to = path.join(dir, relative);
	const there = fs.lstatSync(to, { throwIfNoEntry: false });
	if (there === undefined) {
		makeLink(to, target);
		into.added.push(relative);
	} else if (there.isSymbolicLink() && fs.readlinkSync(to) === target) {
		into.kept.push(relative);
	} else {
		into.notes.push(
			`${relative} is yours, so Baseplate's skills in ${path.posix.normalize(path.posix.join(path.posix.dirname(relative), target))}/ aren't linked into it: link or copy them there, or point your agent tool at that folder.`,
		);
	}
}

/** What the first run recorded of a file; a later version's text, in `from`, is new to the project only where it changed. */
function beforeOf(dir: string, file: string, version: string, from: string): Before {
	const first = readBase(dir);
	const text = first?.files[file];
	return {
		text,
		handled: text !== undefined && (first?.version === version || text === fs.readFileSync(from, "utf8")),
	};
}

const finished = (result: Adopted): Adopted => ({
	...result,
	added: [...new Set(result.added)].sort(),
	clashes: [...new Set(result.clashes)].sort(),
});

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
			beforeOf(dir, COMPOSED_LAST, spec.version, from),
		);
		const kit = readAgentFiles(temp, kitOf(modelOf(dir).language)).files;
		writeBase(dir, {
			version: spec.version,
			files: { ...result.base, ...(kit[COMPOSED_LAST] === undefined ? {} : { [COMPOSED_LAST]: kit[COMPOSED_LAST] }) },
		});
	} finally {
		fs.rmSync(temp, { recursive: true, force: true });
	}
	return finished(result);
}

function ignoredByKit(language: string): string[] {
	const lines = fs.readFileSync(templateFile(templateEmpty(language), ".gitignore"), "utf8").split(/\r?\n/);
	const generated = generatedProjects(true);
	return lines
		.filter((line) => line.trim() !== "" && !line.startsWith("#") && !/^\/(Server|Dev)?Packages$/.test(line))
		.map((line) =>
			line === "game.project.json" ? generated.game : line === "test.project.json" ? generated.test : line,
		);
}

const normalized = (line: string) => {
	const negated = line.startsWith("!");
	const rest = (negated ? line.slice(1) : line)
		.trim()
		.replace(/^(\*\*\/|\/)/, "")
		.replace(/\/$/, "");
	return `${negated ? "!" : ""}${rest}`;
};

export function ignoreGenerated(dir: string, language: string): string[] {
	const file = path.join(dir, ".gitignore");
	const own = (project: string) => fs.existsSync(path.join(dir, project));
	const { text, missing } = withIgnored(readIfThere(file) ?? "", language, own);
	if (missing.length > 0) fs.writeFileSync(file, text);
	return missing;
}

function withIgnored(text: string, language: string, own: (project: string) => boolean) {
	const have = new Set(text.split(/\r?\n/).map(normalized));
	const missing = ignoredByKit(language).filter(
		(line) => !have.has(normalized(line)) && !(/\.project\.json$/.test(line) && own(normalized(line))),
	);
	if (missing.length === 0) return { text, missing };
	const eol = text.includes("\r\n") ? "\r\n" : "\n";
	const head = text === "" || text.endsWith("\n") ? "" : eol;
	const added = `${head}${text === "" ? "" : eol}# Written by Baseplate's tasks${eol}${missing.join(eol)}${eol}`;
	return { text: `${text}${added}`, missing };
}

function writeAdoption(dir: string, project: ExistingProject, spec: AdoptSpec) {
	const kept = readRecord(dir) ?? {};
	writeRecord(dir, {
		...kept,
		name: spec.name,
		version: spec.version,
		language: project.language,
		adopted: spec.adoption,
		agents: spec.agents,
		...(project.fromPlace === undefined ? {} : { place: project.fromPlace }),
	});
}

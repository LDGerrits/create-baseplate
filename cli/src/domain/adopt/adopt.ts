import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { templateAdopt, templateBase } from "../../base/template.ts";
import { CLASH_SUFFIX, readAgentFiles, writeBase } from "../agent-files/agent-files.ts";
import type { ExistingProject } from "./detect.ts";

/** How much of Baseplate an existing project takes: the agent setup with the tools, or the tools alone. */
export type Adoption = "agents" | "tools";

/** A request to add Baseplate to the project in `dir`, from `create-baseplate adopt` or create's question. */
export interface AdoptRequest {
	dir: string;
	adoption: Adoption;
	install: boolean;
	json: boolean;
}

/** The choices for a folder that already holds a Roblox project, as `create-baseplate` asks them. */
export const ADOPTION_CHOICES = [
	{
		value: "agents",
		label: "Add the agent setup to it",
		hint: "the tools, the check, AGENTS.md, the hooks and Studio's MCP; your code stays as it is",
	},
	{ value: "tools", label: "Add the tools only", hint: "mise and the check, without agent files" },
	{ value: "new", label: "Create a new game in another folder" },
] as const;

export interface AdoptSpec {
	name: string;
	adoption: Adoption;
	/** The create-baseplate that adds it. */
	version: string;
}

/** Why Baseplate can't be added to the project yet, if it can't. */
export function adoptionProblem(project: ExistingProject): string | undefined {
	if (project.packageProblem !== undefined) return project.packageProblem;
	if (project.language === "typescript") {
		return "It's a roblox-ts project, and create-baseplate adds itself only to Luau projects so far. Create a new game in another folder, or wait for a release that adopts roblox-ts.";
	}
	if (project.projectFile === undefined) {
		return "It has no Rojo project file (*.project.json), and create-baseplate adds itself only to Rojo projects so far. Create a new game in another folder and move the place's contents into it.";
	}
	// A mise.toml create-baseplate wrote, adding the tools before, is the one it may take the place of.
	if (project.mise && project.adopted === undefined) {
		return "It already has a mise.toml, which create-baseplate doesn't merge into yet. Move it aside, add Baseplate, then merge the two by hand.";
	}
	return undefined;
}

/** A path as a word of a task's command: quoted when it has a space or a quote. */
const word = (file: string) => (/^[\w./@+-]+$/.test(file) ? file : `"${file.replaceAll('"', '\\"')}"`);

/** What the check lints: StyLua and Selene, each when the project configures it and maps code to lint. */
export const linted = (project: ExistingProject) => ({
	stylua: project.stylua !== undefined && project.sources.length > 0,
	selene: project.selene && project.sources.length > 0,
});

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

// The template's own pins of the tools an existing project's check needs, by GitHub repo.
const ROJO = "rojo-rbx/rojo";
const STYLUA = "johnnymorganz/stylua";
const SELENE = "kampfkarren/selene";
const WALLY = "upliftgames/wally";

/**
 * The project's mise.toml: Node for the hooks and scripts, the tool manager's pins (in the
 * template's form of a tool it also pins, such as selene from aqua), the tools the check needs
 * that the manager didn't pin, at the template's versions, the check and the install.
 */
export function miseToml(project: ExistingProject, templateMise: string, adoption: Adoption): string {
	const template = toolLines(templateMise);
	const byRepo = new Map(
		[...template].flatMap(([key, value]) => {
			const repo = repoOf(key);
			return repo === undefined ? [] : [[repo, { key, value }] as const];
		}),
	);
	const tools: string[] = [`node = ${template.get("node") ?? '"24"'}`];
	const pinned = new Set<string>();
	for (const pin of project.manager?.pins ?? []) {
		const repo = pin.repo.toLowerCase();
		const known = byRepo.get(repo);
		const value = known?.value.startsWith("{")
			? known.value.replace(/version\s*=\s*"[^"]*"/, `version = "${pin.version}"`)
			: `"${pin.version}"`;
		tools.push(`${known?.key ?? `"github:${pin.repo}"`} = ${value}`);
		pinned.add(repo);
	}
	const needed = [
		ROJO,
		...(project.stylua ? [STYLUA] : []),
		...(project.selene ? [SELENE] : []),
		...(project.wally ? [WALLY] : []),
	];
	for (const repo of needed.filter((repo) => !pinned.has(repo))) {
		const known = byRepo.get(repo);
		if (known !== undefined) tools.push(`${known.key} = ${known.value}`);
	}
	const sources = project.sources.map(word).join(" ");
	const lint = linted(project);
	const check = [
		...(project.manager === undefined ? [] : ["node .agents/scripts/check-pins.ts"]),
		"mise run --quiet build",
		...(lint.stylua ? [`stylua --check ${sources}`] : []),
		...(lint.selene ? [`selene ${sources}`] : []),
		...(adoption === "agents" ? ["node .agents/scripts/check-passed.ts"] : []),
	];
	const install = [
		...(project.wally ? ["wally install"] : []),
		...(adoption === "agents" ? ["node .agents/scripts/setup.ts"] : []),
	];
	const list = (items: string[]) => `[\n${items.map((item) => `\t${JSON.stringify(item)},`).join("\n")}\n]`;
	const imported =
		project.manager === undefined
			? ""
			: `# The pins from ${project.manager.file}, which mise installs here. Keep the two at the same\n# versions: the check fails when they differ.\n`;
	return `${imported}[tools]
${tools.join("\n")}

[settings]
# mise.lock records each tool's download and checksum for these platforms; \`mise install\` refuses a
# download that doesn't match. After changing a pin above, run \`mise lock\` and commit mise.lock.
locked = true
lockfile_platforms = ["linux-x64", "linux-arm64", "macos-arm64", "macos-x64", "windows-x64", "windows-arm64"]
${
	install.length === 0
		? ""
		: `
[tasks.install]
description = "Install the packages and set up this clone; safe to rerun"
run = ${list(install)}
`
}
[tasks.build]
description = ${JSON.stringify(`Build the place from ${project.projectFile} to build/game.rbxl`)}
run = ${list([`node -e "require('fs').mkdirSync('build',{recursive:true})"`, `rojo build ${word(project.projectFile ?? "")} --output build/game.rbxl`])}

[tasks.check]
description = "The one command to run after every change: build the place${lint.stylua ? ", check the formatting" : ""}${lint.selene ? ", lint" : ""}${project.manager === undefined ? "" : `, and compare ${project.manager.file}'s pins with mise.toml's`}. create-baseplate wrote these steps from the project's files; add the project's own tests and checks to the list"
run = ${list(check)}
`;
}

/** The project's AGENTS.md, from what its files say. */
export function agentsMd(project: ExistingProject, name: string): string {
	const lint = linted(project);
	const dirs = project.sources
		.map((source) => (/\.luau?$/.test(source) ? `\`${source}\`` : `\`${source}/\``))
		.join(", ");
	const tools = [
		"rojo",
		...(project.wally ? ["wally"] : []),
		...(lint.stylua ? ["stylua"] : []),
		...(lint.selene ? ["selene"] : []),
		...(project.manager?.pins.map((pin) => pin.name) ?? []),
	];
	return `# ${name}

A Roblox game in Luau, built with Rojo from \`${project.projectFile}\`${dirs === "" ? "" : `: its code is in ${dirs}`}. This file describes how the project is set up for agents; add what you learn about the game itself (its systems, where code goes, its conventions) as you go, so the next session starts from it.

## Look it up, don't recall it

What you remember of the Roblox API, Luau and this project's packages is likely out of date. Read the docs that match: https://create.roblox.com/docs/llms.txt for the engine (add \`.md\` to a page's link for Markdown), https://luau.org for the language${project.wally ? ", and a package's own folder under `Packages/` for its API" : ""}. Before you change something, read the code that uses it. Where this file and the code disagree, the code is right: follow it, and say so when you report back.

## Checking your work

\`mise run check\` is the check: it builds the place${lint.stylua ? ", checks the formatting (StyLua; `stylua <files>` fixes it)" : ""}${lint.selene ? ", lints (Selene)" : ""}${project.manager === undefined ? "" : `, and fails when ${project.manager.file} and mise.toml pin a tool at different versions`}. A hook runs it when you stop and hands you what failed; in a tool without hooks, run it yourself before you finish. Its steps are the \`check\` task in \`mise.toml\`: when the project gains tests or a type check, add them there.

The tools come from mise (\`mise.toml\`, locked in \`mise.lock\`): ${tools.map((tool) => `\`${tool}\``).join(", ")}${project.manager === undefined ? "" : `. \`${project.manager.file}\` pins them too, for whoever uses ${project.manager.file.replace(".toml", "")}; a ${project.manager.file.replace(".toml", "")} shim on the PATH can answer for a tool before mise does, so run tools through mise (\`mise run …\`, or \`mise x -- <tool>\`)`}. To add or update a tool, pin it in \`mise.toml\`${project.manager === undefined ? "" : ` and ${project.manager.file}`}, then run \`mise lock\` and \`mise install\`.

## Studio

The code is in files and Rojo syncs it into Studio: write and change code on disk, never in Studio, where the next sync overwrites it. To see it run, ask the user to open the place in Studio and start \`rojo serve ${project.projectFile}\` (or run it yourself in the background) and connect Rojo's plugin. Then drive Studio through Roblox Studio's MCP server, which \`mise run install\` registers with your agent tool: read its output, play, take screenshots, inspect instances. A hook stops edits to scripts in Studio, Open Cloud calls, and Luau run in Studio that reaches the live game's data.

## Releases

You make a release ready and the user ships it: a hook stops \`rojo upload\` and a \`publish\` task.

## Writing for people

Comments, commit messages and pull requests are read by someone who never saw this conversation. Say what the code does and why. When you report back, say how you checked the work.
`;
}

/** Writes the files Baseplate adds into `kit`, an empty folder. */
function renderKit(kit: string, project: ExistingProject, spec: AdoptSpec) {
	if (spec.adoption === "agents") fs.cpSync(templateAdopt("luau"), kit, { recursive: true });
	else if (project.manager !== undefined) {
		fs.mkdirSync(path.join(kit, ".agents/scripts"), { recursive: true });
		fs.copyFileSync(path.join(templateAdopt("luau"), ".agents/package.json"), path.join(kit, ".agents/package.json"));
		for (const script of ["tool-pins.ts", "check-pins.ts"]) {
			fs.copyFileSync(
				path.join(templateAdopt("luau"), ".agents/scripts", script),
				path.join(kit, ".agents/scripts", script),
			);
		}
	}
	fs.writeFileSync(
		path.join(kit, "mise.toml"),
		miseToml(project, fs.readFileSync(path.join(templateBase("luau"), "mise.toml"), "utf8"), spec.adoption),
	);
	if (spec.adoption === "agents") fs.writeFileSync(path.join(kit, "AGENTS.md"), agentsMd(project, spec.name));
}

/** The agent files Baseplate adds to the project, as this version writes them. */
export function kitAgentFiles(project: ExistingProject, spec: AdoptSpec) {
	const temp = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-adopt-"));
	try {
		renderKit(temp, project, spec);
		return readAgentFiles(temp);
	} finally {
		fs.rmSync(temp, { recursive: true, force: true });
	}
}

export interface Adopted {
	/** Files Baseplate added. */
	added: string[];
	/** Files the project had already, whose Baseplate version is beside them as `<file>.baseplate-new`. */
	clashes: string[];
}

/**
 * Adds Baseplate to the existing project in `dir`: the kit's files where the project has none, the
 * kit's version beside a file it has (`<file>.baseplate-new`, to merge by hand), the build folder
 * ignored, and package.json's `baseplate` field, which `create-baseplate sync` reads.
 */
export function adoptProject(dir: string, project: ExistingProject, spec: AdoptSpec): Adopted {
	const problem = adoptionProblem(project);
	if (problem !== undefined) throw new Error(problem);
	const temp = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-adopt-"));
	const added: string[] = [];
	const clashes: string[] = [];
	try {
		renderKit(temp, project, spec);
		for (const file of fs.readdirSync(temp, { recursive: true, encoding: "utf8" })) {
			const from = path.join(temp, file);
			if (!fs.statSync(from).isFile()) continue;
			const to = path.join(dir, file);
			const relative = file.split(path.sep).join("/");
			fs.mkdirSync(path.dirname(to), { recursive: true });
			if (!fs.existsSync(to)) {
				fs.copyFileSync(from, to);
				fs.chmodSync(to, fs.statSync(from).mode);
				added.push(relative);
			} else if (fs.readFileSync(to, "utf8") !== fs.readFileSync(from, "utf8")) {
				fs.copyFileSync(from, to + CLASH_SUFFIX);
				clashes.push(relative);
			}
		}
		if (spec.adoption === "agents") writeBase(dir, { version: spec.version, files: readAgentFiles(temp).files });
	} finally {
		fs.rmSync(temp, { recursive: true, force: true });
	}
	ignoreBuild(dir);
	writeAdoption(dir, spec);
	return { added: added.sort(), clashes: clashes.sort() };
}

function ignoreBuild(dir: string) {
	const file = path.join(dir, ".gitignore");
	const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
	if (text.split(/\r?\n/).some((line) => /^\/?build\/?$/.test(line.trim()))) return;
	fs.writeFileSync(file, `${text}${text === "" || text.endsWith("\n") ? "" : "\n"}/build/\n`);
}

/** Records in package.json which create-baseplate added itself, and how much of it. */
function writeAdoption(dir: string, spec: AdoptSpec) {
	const file = path.join(dir, "package.json");
	const pkg = fs.existsSync(file)
		? (JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>)
		: { private: true };
	// `create-baseplate sync` names the project from here, as adopt did.
	pkg.name ??= spec.name;
	const kept = typeof pkg.baseplate === "object" && pkg.baseplate !== null ? pkg.baseplate : {};
	pkg.baseplate = { ...kept, version: spec.version, language: "luau", adopted: spec.adoption };
	fs.writeFileSync(file, `${JSON.stringify(pkg, undefined, "\t")}\n`);
}

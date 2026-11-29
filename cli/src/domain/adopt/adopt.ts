import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { templateAdopt, templateBase } from "../../base/template.ts";
import { CLASH_SUFFIX, readAgentFiles, writeBase } from "../agent-files/agent-files.ts";
import type { ExistingProject, PackageManager } from "./detect.ts";

/** How much of Baseplate an existing project takes: the agent setup with the tools, or the tools alone. */
export type Adoption = "agents" | "tools";

/** A request to add Baseplate to the project in `dir`, from `create-baseplate adopt` or create's question. */
export interface AdoptRequest {
	dir: string;
	/** The saved place to start from, in a folder with several and no project file. */
	place?: string | undefined;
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

/** A path as a word of a task's command: quoted when it has a space or a quote. */
const word = (file: string) => (/^[\w./@+-]+$/.test(file) ? file : `"${file.replaceAll('"', '\\"')}"`);

/** What the check lints: StyLua and Selene, each when the project configures it and maps code to lint. */
export const linted = (project: ExistingProject) => ({
	stylua: project.language === "luau" && project.stylua !== undefined && project.sources.length > 0,
	selene: project.language === "luau" && project.selene && project.sources.length > 0,
	eslint: project.language === "typescript" && project.node?.eslint === true && project.sources.length > 0,
	prettier: project.language === "typescript" && project.node?.prettier === true && project.sources.length > 0,
});

/** The linters and formatters the project configures, whether or not there's code to run them on. */
export const configuredLinters = (project: ExistingProject) =>
	project.language === "typescript"
		? [...(project.node?.eslint === true ? ["ESLint"] : []), ...(project.node?.prettier === true ? ["Prettier"] : [])]
		: [...(project.stylua === undefined ? [] : ["StyLua"]), ...(project.selene ? ["Selene"] : [])];

const ADD: Record<PackageManager, string> = {
	pnpm: "pnpm add",
	npm: "npm install",
	yarn: "corepack yarn add",
	bun: "bun add",
};

const INSTALL: Record<PackageManager, string> = {
	pnpm: "pnpm install",
	npm: "npm install",
	// Node's corepack runs the yarn that package.json's packageManager names.
	yarn: "corepack yarn install",
	bun: "bun install",
};

/** The steps create-baseplate writes for the project: what it installs, builds and checks, and what each says. */
export interface Plan {
	/** Tools the steps need besides the manager's pins, by GitHub repo, at the template's versions. */
	repos: string[];
	/** Other mise tools, such as pnpm, as `name = "version"` lines. */
	tools: string[];
	install: string[];
	build: string[];
	check: string[];
	/** What the check does, as phrases: "build the place", "lint (ESLint)". */
	says: string[];
	/** The project's package manager runs the tools its packages bring, from node_modules/.bin. */
	nodeBin: boolean;
}

export function planOf(project: ExistingProject, adoption: Adoption, templatePnpm: string | undefined): Plan {
	const lint = linted(project);
	const sources = project.sources.map(word).join(" ");
	const typescript = project.language === "typescript";
	const node = project.node;
	const manager = node?.manager ?? "npm";
	const tools =
		typescript && manager === "pnpm"
			? [`pnpm = ${node?.managerVersion === undefined ? (templatePnpm ?? '"latest"') : `"${node.managerVersion}"`}`]
			: typescript && manager === "bun"
				? [`bun = "${node?.managerVersion ?? "latest"}"`]
				: [];
	const build = [
		`node -e "require('fs').mkdirSync('build',{recursive:true})"`,
		...(typescript ? ["rbxtsc"] : []),
		`rojo build ${word(project.projectFile ?? "")} --output build/game.rbxl`,
	];
	return {
		repos: [
			ROJO,
			...(lint.stylua ? [STYLUA] : []),
			...(lint.selene ? [SELENE] : []),
			...(project.wally ? [WALLY] : []),
		],
		tools,
		install: [
			...(typescript ? [INSTALL[manager]] : []),
			...(project.wally ? ["wally install"] : []),
			...(adoption === "agents" ? ["node .agents/scripts/setup.ts"] : []),
		],
		build,
		check: [
			...(project.manager === undefined ? [] : ["node .agents/scripts/check-pins.ts"]),
			"mise run --quiet build",
			...(lint.stylua ? [`stylua --check ${sources}`] : []),
			...(lint.selene ? [`selene ${sources}`] : []),
			// ESLint 8 lints only .js files it finds in a folder, unless told the extensions.
			...(lint.eslint ? [`eslint ${(node?.eslintMajor ?? 9) < 9 ? "--ext .ts,.tsx " : ""}${sources}`] : []),
			...(lint.prettier ? [`prettier --check ${sources}`] : []),
			...(adoption === "agents" ? ["node .agents/scripts/check-passed.ts"] : []),
		],
		says: [
			...(typescript ? ["compile the TypeScript (rbxtsc, which type-checks it)"] : []),
			"build the place",
			...(lint.stylua ? ["check the formatting (StyLua)"] : []),
			...(lint.selene ? ["lint (Selene)"] : []),
			...(lint.eslint ? ["lint (ESLint)"] : []),
			...(lint.prettier ? ["check the formatting (Prettier)"] : []),
			...(project.manager === undefined ? [] : [`compare ${project.manager.file}'s pins with mise.toml's`]),
		],
		nodeBin: typescript,
	};
}

/**
 * What the adopted check does, and what a game create-baseplate makes checks besides, which this
 * one leaves to the project: said plainly, so no one takes it for the same check.
 */
export function checkSummary(project: ExistingProject, adoption: Adoption): string {
	const plan = planOf(project, adoption, undefined);
	const missing = [
		...(project.language === "luau" ? ["type-check the Luau (luau-lsp)"] : []),
		"run tests",
		"run on each commit (a git hook)",
	];
	return `The check here does this: ${sentence(plan.says)}. Unlike a game create-baseplate makes, it doesn't ${missing.slice(0, -1).join(", ")} or ${missing.at(-1)}: add those to the check task in mise.toml when the project has them.`;
}

/** Whether the project's mise.toml has an install task to run after adopting. */
export const hasInstallTask = (project: ExistingProject, adoption: Adoption) =>
	planOf(project, adoption, undefined).install.length > 0;

const sentence = (phrases: string[]) =>
	phrases.length <= 1 ? (phrases[0] ?? "") : `${phrases.slice(0, -1).join(", ")} and ${phrases.at(-1)}`;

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
 * template's form of a tool it also pins, such as selene from aqua), the tools the steps need
 * that the manager didn't pin, at the template's versions, and the install, build and check.
 */
export function miseToml(project: ExistingProject, templateMise: string, adoption: Adoption): string {
	const template = toolLines(templateMise);
	const plan = planOf(project, adoption, template.get("pnpm"));
	const byRepo = new Map(
		[...template].flatMap(([key, value]) => {
			const repo = repoOf(key);
			return repo === undefined ? [] : [[repo, { key, value }] as const];
		}),
	);
	const tools: string[] = [`node = ${template.get("node") ?? '"24"'}`, ...plan.tools];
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
	for (const repo of plan.repos.filter((repo) => !pinned.has(repo))) {
		const known = byRepo.get(repo);
		if (known !== undefined) tools.push(`${known.key} = ${known.value}`);
	}
	const list = (items: string[]) => `[\n${items.map((item) => `\t${JSON.stringify(item)},`).join("\n")}\n]`;
	const imported =
		project.manager === undefined
			? ""
			: `# The pins from ${project.manager.file}, which mise installs here. Keep the two at the same\n# versions: the check fails when they differ.\n`;
	const env = plan.nodeBin
		? `
[env]
# The tools the project's packages bring (rbxtsc, eslint), by name in the tasks below.
_.path = ["{{config_root}}/node_modules/.bin"]
`
		: "";
	const install =
		plan.install.length === 0
			? ""
			: `
[tasks.install]
description = "Install the packages and set up this clone; safe to rerun"
run = ${list(plan.install)}
`;
	return `${imported}[tools]
${tools.join("\n")}

[settings]
# mise.lock records each tool's download and checksum for these platforms; \`mise install\` refuses a
# download that doesn't match. After changing a pin above, run \`mise lock\` and commit mise.lock.
locked = true
lockfile_platforms = ["linux-x64", "linux-arm64", "macos-arm64", "macos-x64", "windows-x64", "windows-arm64"]
${env}${install}
[tasks.build]
description = ${JSON.stringify(`Build the place from ${project.projectFile} to build/game.rbxl${plan.nodeBin ? ", compiling the TypeScript first" : ""}`)}
run = ${list(plan.build)}

[tasks.check]
description = ${JSON.stringify(`The one command to run after every change: ${sentence(plan.says)}. create-baseplate wrote these steps from the project's files; add the project's own tests and checks to the list`)}
run = ${list(plan.check)}
`;
}

/** The project's AGENTS.md, from what its files say. */
export function agentsMd(project: ExistingProject, name: string): string {
	const plan = planOf(project, "agents", undefined);
	const lint = linted(project);
	const typescript = project.language === "typescript";
	const manager = project.node?.manager ?? "npm";
	const dirs = project.sources
		.map((source) => (/\.luau?$/.test(source) ? `\`${source}\`` : `\`${source}/\``))
		.join(", ");
	// The manager's pins usually name Rojo and the linters again.
	const tools = [
		...new Set([
			"rojo",
			...(project.wally ? ["wally"] : []),
			...(lint.stylua ? ["stylua"] : []),
			...(lint.selene ? ["selene"] : []),
			...(project.manager?.pins.map((pin) => pin.name) ?? []),
		]),
	];
	const managerName = project.manager?.file.replace(".toml", "");
	const intro = typescript
		? `A Roblox game in roblox-ts: TypeScript${dirs === "" ? "" : ` in ${dirs}`}, which \`rbxtsc\` compiles to Luau in \`out/\`, and Rojo builds the place from \`${project.projectFile}\`.`
		: `A Roblox game in Luau, built with Rojo from \`${project.projectFile}\`${dirs === "" ? "" : `: its code is in ${dirs}`}.`;
	const lookUp = typescript
		? `What you remember of the Roblox API, roblox-ts and this project's packages is likely out of date. Read the docs that match: https://create.roblox.com/docs/llms.txt for the engine (add \`.md\` to a page's link for Markdown), https://roblox-ts.com/docs for roblox-ts, the types in \`node_modules/@rbxts/types/include/generated/None.d.ts\` for the API as roblox-ts types it, and a package's own folder under \`node_modules/@rbxts/\` for its API.`
		: `What you remember of the Roblox API, Luau and this project's packages is likely out of date. Read the docs that match: https://create.roblox.com/docs/llms.txt for the engine (add \`.md\` to a page's link for Markdown), https://luau.org for the language${project.wally ? ", and a package's own folder under `Packages/` for its API" : ""}.`;
	const packages = typescript
		? `\n\nThe packages are ${manager}'s: add one with \`${ADD[manager]} <package>\` (roblox-ts packages are \`@rbxts/<name>\`), and install them with \`mise run install\`. \`out/\` and \`include/\` are rbxtsc's output: edit the TypeScript, never them (a hook stops edits there).`
		: "";
	return `# ${name}

${intro} This file describes how the project is set up for agents; add what you learn about the game itself (its systems, where code goes, its conventions) as you go, so the next session starts from it.

## Look it up, don't recall it

${lookUp} Before you change something, read the code that uses it. Where this file and the code disagree, the code is right: follow it, and say so when you report back.

## Checking your work

\`mise run check\` is the check. Its steps: ${sentence(plan.says)}. A hook runs it when you stop and hands you what failed; in a tool without hooks, run it yourself before you finish. Its steps are the \`check\` task in \`mise.toml\`: when the project gains tests or a type check, add them there.

The tools come from mise (\`mise.toml\`, locked in \`mise.lock\`): ${tools.map((tool) => `\`${tool}\``).join(", ")}${typescript ? ", and Node for the packages' tools (`rbxtsc`, `eslint`), which mise's tasks find in `node_modules/.bin`" : ""}${project.manager === undefined ? "" : `. \`${project.manager.file}\` pins them too, for whoever uses ${managerName}; a ${managerName} shim on the PATH can answer for a tool before mise does, so run tools through mise (\`mise run …\`, or \`mise x -- <tool>\`)`}. To add or update a tool, pin it in \`mise.toml\`${project.manager === undefined ? "" : ` and ${project.manager.file}`}, then run \`mise lock\` and \`mise install\`.${packages}

## Studio

${project.fromPlace === undefined ? "" : `Studio keeps the world in \`${project.fromPlace}\`: Rojo manages only the services \`${project.projectFile}\` maps, and the rest of the place stays as Studio saved it. A script outside those services stays in the place, where the hook stops you editing it: to change one, ask the user, or move it into a mapped service's folder under \`src/\` with their go-ahead. `}The code is in files and Rojo syncs it into Studio: write and change code on disk, never in Studio, where the next sync overwrites it. To see it run, ask the user to open the place in Studio and start ${typescript ? "`rbxtsc -w` (compiles each change) and " : ""}\`rojo serve ${project.projectFile}\` (or run ${typescript ? "them" : "it"} yourself in the background) and connect Rojo's plugin. Then drive Studio through Roblox Studio's MCP server, which \`mise run install\` registers with your agent tool: read its output, play, take screenshots, inspect instances. A hook stops edits to scripts in Studio, Open Cloud calls, and Luau run in Studio that reaches the live game's data.

## Releases

You make a release ready and the user ships it: a hook stops \`rojo upload\` and a \`publish\` task.

## Writing for people

Comments, commit messages and pull requests are read by someone who never saw this conversation. Say what the code does and why. When you report back, say how you checked the work.
`;
}

/** Writes the files Baseplate adds into `kit`, an empty folder. */
function renderKit(kit: string, project: ExistingProject, spec: AdoptSpec) {
	if (spec.adoption === "agents") fs.cpSync(templateAdopt(), kit, { recursive: true });
	else if (project.manager !== undefined) {
		fs.mkdirSync(path.join(kit, ".agents/scripts"), { recursive: true });
		fs.copyFileSync(path.join(templateAdopt(), ".agents/package.json"), path.join(kit, ".agents/package.json"));
		for (const script of ["tool-pins.ts", "check-pins.ts"]) {
			fs.copyFileSync(path.join(templateAdopt(), ".agents/scripts", script), path.join(kit, ".agents/scripts", script));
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
	writeAdoption(dir, project, spec);
	return { added: added.sort(), clashes: clashes.sort() };
}

function ignoreBuild(dir: string) {
	const file = path.join(dir, ".gitignore");
	const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
	if (text.split(/\r?\n/).some((line) => /^\/?build\/?$/.test(line.trim()))) return;
	fs.writeFileSync(file, `${text}${text === "" || text.endsWith("\n") ? "" : "\n"}/build/\n`);
}

/** Records in package.json which create-baseplate added itself, and how much of it. */
function writeAdoption(dir: string, project: ExistingProject, spec: AdoptSpec) {
	const file = path.join(dir, "package.json");
	const pkg = fs.existsSync(file)
		? (JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>)
		: { private: true };
	// `create-baseplate sync` names the project from here, as adopt did.
	pkg.name ??= spec.name;
	const kept = typeof pkg.baseplate === "object" && pkg.baseplate !== null ? pkg.baseplate : {};
	pkg.baseplate = {
		...kept,
		version: spec.version,
		language: project.language,
		adopted: spec.adoption,
		// The place the project was made from, which Studio keeps the world in.
		...(project.fromPlace === undefined ? {} : { place: project.fromPlace }),
	};
	fs.writeFileSync(file, `${JSON.stringify(pkg, undefined, "\t")}\n`);
}

import fs from "node:fs";
import path from "node:path";
import { installAddOns, miseTools } from "../add-ons/apply.ts";
import { isMultiPlace, isRojoLayout } from "../add-ons/questions.ts";
import { removeAgentTools } from "../agent-files/agent-tools.ts";
import { composeAgentsFile } from "../kit/agents.ts";
import { composeKit } from "../kit/compose.ts";
import { dropRogenConfig, makeRojoLayout } from "../layout/rojo-layout.ts";
import { makeMultiPlace } from "../places/multi-place.ts";
import { writeOrigin } from "./origin.ts";
import { setProjectName } from "./project-name.ts";
import { dropToolingTests, scaffoldEmpty, scaffoldProject } from "./scaffold.ts";
import type { GameSpec } from "./spec.ts";

export interface Rendered {
	/** Files the folder already had that the template replaced. */
	replaced: string[];
	/**
	 * Lockfiles the add-ons left behind until an install: the game's pnpm-lock.yaml (packages), wally.lock
	 * (a Luau game's Wally packages) and mise.lock (tools). The template's lockfiles lock the base only;
	 * an empty project has a mise.lock of the tools it pins, and needs the install for its packages'.
	 */
	stale: { packages: boolean; wally: boolean; tools: boolean };
}

// A Luau game has no package.json: its Node packages are the kit's, in .baseplate/tooling.
const packages = (dir: string) => {
	const file = path.join(dir, "package.json");
	if (!fs.existsSync(file)) return undefined;
	const pkg = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
	return JSON.stringify([pkg.dependencies, pkg.devDependencies]);
};
// The packages, not the comments around them: Rojo's layout rewrites a comment, which leaves the lockfile as it was.
const wallyPackages = (dir: string) => {
	const wally = path.join(dir, "wally.toml");
	if (!fs.existsSync(wally)) return undefined;
	return fs
		.readFileSync(wally, "utf8")
		.split("\n")
		.filter((line) => !line.trimStart().startsWith("#"))
		.join("\n");
};
const tools = (dir: string) => miseTools(fs.readFileSync(path.join(dir, "mise.toml"), "utf8"));

/**
 * Makes the game `spec` describes in `dir`, which must be missing, empty or a new repo: the
 * language's starter, or its empty project, named, with the kit it qualifies for (kit.json) and its
 * AGENTS.md, then a starter's add-ons, in several places or in Rojo's layout when chosen, and its origin
 * recorded.
 * Creating a game and syncing one's agent files both make it this way.
 *
 * The origin goes in before the kit, since the kit's conditions read the game's model, which reads
 * the choices from the record.
 */
export function renderGame(dir: string, spec: GameSpec, options: { keepToolingTests: boolean }): Rendered {
	const empty = spec.start === "empty";
	const replaced = empty ? scaffoldEmpty(dir, spec.language) : scaffoldProject(dir, spec.language);
	setProjectName(dir, spec.name);
	const rojo = !empty && isRojoLayout(spec.choices);
	// The kit's conditions read a project nobody writes the project file of, as Rojo's layout is.
	if (rojo) dropRogenConfig(dir);
	writeOrigin(dir, spec);
	composeKit(dir, spec.language, undefined, { name: spec.name });
	composeAgentsFile(dir, spec.language, spec.name);
	const before = { packages: packages(dir), wally: wallyPackages(dir), tools: tools(dir) };
	if (!empty) {
		installAddOns(dir, spec.language, spec.choices);
		if (isMultiPlace(spec.choices)) makeMultiPlace(dir, spec.name, spec.language, spec.choices);
		if (rojo) makeRojoLayout(dir, spec.language, spec.name, spec.choices);
	}
	removeAgentTools(dir, spec.agents);
	if (!options.keepToolingTests) dropToolingTests(dir);
	return {
		replaced,
		stale: {
			// Only a game with a package.json of its own has a lockfile to bring up to date.
			packages: packages(dir) !== undefined && (empty || packages(dir) !== before.packages),
			wally: wallyPackages(dir) !== before.wally,
			tools: tools(dir) !== before.tools,
		},
	};
}

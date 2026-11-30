import fs from "node:fs";
import path from "node:path";
import { installAddOns, miseTools } from "../add-ons/apply.ts";
import { isMultiPlace } from "../add-ons/questions.ts";
import { removeAgentTools } from "../agent-files/agent-tools.ts";
import { composeKit } from "../kit/compose.ts";
import { makeMultiPlace } from "../places/multi-place.ts";
import { writeOrigin } from "./origin.ts";
import { setProjectName } from "./project-name.ts";
import { dropToolingTests, scaffoldProject } from "./scaffold.ts";
import type { GameSpec } from "./spec.ts";

export interface Rendered {
	/** Files the folder already had that the template replaced. */
	replaced: string[];
	/**
	 * Lockfiles the add-ons left behind until an install: pnpm-lock.yaml (packages), wally.lock
	 * (a Luau game's Wally packages) and mise.lock (tools). The template's lockfiles lock the base only.
	 */
	stale: { packages: boolean; wally: boolean; tools: boolean };
}

const packages = (dir: string) => {
	const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")) as Record<string, unknown>;
	return JSON.stringify([pkg.dependencies, pkg.devDependencies]);
};
const wallyPackages = (dir: string) => {
	const wally = path.join(dir, "wally.toml");
	return fs.existsSync(wally) ? fs.readFileSync(wally, "utf8") : undefined;
};
const tools = (dir: string) => miseTools(fs.readFileSync(path.join(dir, "mise.toml"), "utf8"));

/**
 * Makes the game `spec` describes in `dir`, which must be missing, empty or a new repo: the
 * language's starter, named, with the kit it qualifies for (kit.json), its add-ons, in several
 * places when chosen, and its origin recorded. Creating a game and syncing one's agent files both
 * make it this way.
 *
 * The origin goes in before the kit, since the kit's conditions read the game's model, which reads
 * the choices from package.json.
 */
export function renderGame(dir: string, spec: GameSpec, options: { keepToolingTests: boolean }): Rendered {
	const replaced = scaffoldProject(dir, spec.language);
	setProjectName(dir, spec.name);
	writeOrigin(dir, spec);
	composeKit(dir, spec.language);
	const before = { packages: packages(dir), wally: wallyPackages(dir), tools: tools(dir) };
	installAddOns(dir, spec.language, spec.choices);
	if (isMultiPlace(spec.choices)) makeMultiPlace(dir, spec.name, spec.language, spec.choices);
	removeAgentTools(dir, spec.agents);
	if (!options.keepToolingTests) dropToolingTests(dir);
	return {
		replaced,
		stale: {
			packages: packages(dir) !== before.packages,
			wally: wallyPackages(dir) !== before.wally,
			tools: tools(dir) !== before.tools,
		},
	};
}

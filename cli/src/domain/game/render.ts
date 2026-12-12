import fs from "node:fs";
import path from "node:path";
import { installAddOns } from "../add-ons/apply.ts";
import { isMultiPlace } from "../add-ons/questions.ts";
import { removeAgentTools } from "../agent-files/agent-tools.ts";
import { composeAgentsFile } from "../kit/agents.ts";
import { composeKit } from "../kit/compose.ts";
import { makeMultiPlace } from "../places/multi-place.ts";
import { writeOrigin } from "./origin.ts";
import { setProjectName } from "./project-name.ts";
import { dropToolingTests, scaffoldEmpty, scaffoldProject } from "./scaffold.ts";
import type { GameSpec } from "./spec.ts";

export interface Rendered {
	replaced: string[];
	/** An empty project's package.json comes without a lockfile. */
	stale: { packages: boolean };
}

export function renderGame(dir: string, spec: GameSpec, options: { keepToolingTests: boolean }): Rendered {
	const empty = spec.start === "empty";
	const replaced = empty ? scaffoldEmpty(dir, spec.language) : scaffoldProject(dir, spec.language);
	setProjectName(dir, spec.name);
	writeOrigin(dir, spec);
	composeKit(dir, spec.language, undefined, { name: spec.name });
	composeAgentsFile(dir, spec.language, spec.name);
	if (!empty) {
		installAddOns(dir, spec.language, spec.choices);
		if (isMultiPlace(spec.choices)) makeMultiPlace(dir, spec.name, spec.language, spec.choices);
	}
	removeAgentTools(dir, spec.agents);
	if (!options.keepToolingTests) dropToolingTests(dir);
	return { replaced, stale: { packages: empty && fs.existsSync(path.join(dir, "package.json")) } };
}

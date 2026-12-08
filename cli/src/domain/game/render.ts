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
	replaced: string[];
	stale: { packages: boolean; wally: boolean; tools: boolean };
}

const packages = (dir: string) => {
	const file = path.join(dir, "package.json");
	if (!fs.existsSync(file)) return undefined;
	const pkg = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
	return JSON.stringify([pkg.dependencies, pkg.devDependencies]);
};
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

export function renderGame(dir: string, spec: GameSpec, options: { keepToolingTests: boolean }): Rendered {
	const empty = spec.start === "empty";
	const replaced = empty ? scaffoldEmpty(dir, spec.language) : scaffoldProject(dir, spec.language);
	setProjectName(dir, spec.name);
	const rojo = !empty && isRojoLayout(spec.choices);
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
			packages: packages(dir) !== undefined && (empty || packages(dir) !== before.packages),
			wally: wallyPackages(dir) !== before.wally,
			tools: tools(dir) !== before.tools,
		},
	};
}

import { installAddOns } from "../add-ons/apply.ts";
import { isMultiPlace } from "../add-ons/questions.ts";
import { removeAgentTools } from "../agent-files/agent-tools.ts";
import { composeAgentsFile } from "../kit/agents.ts";
import { composeKit, dropToolingTests } from "../kit/compose.ts";
import { makeMultiPlaceLuau } from "../places/multi-place-luau.ts";
import { makeMultiPlaceTypeScript } from "../places/multi-place-typescript.ts";
import { writeOrigin } from "./origin.ts";
import { setProjectName } from "./project-name.ts";
import { scaffoldEmpty, scaffoldStarter } from "./scaffold.ts";
import type { GameSpec } from "./spec.ts";

export function renderGame(dir: string, spec: GameSpec, options: { keepToolingTests: boolean }) {
	const { name, language, choices } = spec;
	const empty = spec.start === "empty";
	(empty ? scaffoldEmpty : scaffoldStarter)(dir, language);
	setProjectName(dir, name);
	writeOrigin(dir, spec);
	composeKit(dir, language, undefined, { name });
	composeAgentsFile(dir, language, name);
	if (!empty) {
		installAddOns(dir, language, choices);
		if (isMultiPlace(choices))
			(language === "luau" ? makeMultiPlaceLuau : makeMultiPlaceTypeScript)(dir, name, choices);
	}
	removeAgentTools(dir, spec.agents);
	if (!options.keepToolingTests) dropToolingTests(dir);
}

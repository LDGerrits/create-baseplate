import fs from "node:fs";
import path from "node:path";
import type { AddOnChoices } from "../add-ons/questions.ts";
import { type AgentTool, ALL_AGENT_TOOLS, isAgentTool } from "../agent-files/agent-tools.ts";
import type { GameSpec } from "./spec.ts";

/**
 * What a game records in its package.json's `baseplate` field: which create-baseplate made it, in
 * which language and with which add-ons, so a later update of the template can tell what the game
 * started from.
 */
export interface Origin {
	/** The package's name, which is the game's. */
	name: string | undefined;
	version: string | undefined;
	language: string;
	addOns: Partial<AddOnChoices>;
	/** Set when create-baseplate was added to a project that existed already (`create-baseplate adopt`). */
	adopted: "agents" | "tools" | undefined;
	/** The coding agents it has settings for; every one for a game made before the question. */
	agents: AgentTool[];
}

const LANGUAGE_BEFORE_THE_LANGUAGE_QUESTION = "typescript";

const packageOf = (dir: string) => {
	const file = path.join(dir, "package.json");
	return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>) : undefined;
};

/** The game's origin, or undefined when `dir` isn't a game create-baseplate made. */
export function readOrigin(dir: string): Origin | undefined {
	const pkg = packageOf(dir);
	if (typeof pkg?.baseplate !== "object" || pkg.baseplate === null) return undefined;
	const origin = pkg.baseplate as {
		version?: string;
		language?: string;
		addOns?: Partial<AddOnChoices>;
		adopted?: unknown;
		agents?: unknown;
	};
	return {
		name: typeof pkg.name === "string" ? pkg.name : undefined,
		version: origin.version,
		language: origin.language ?? LANGUAGE_BEFORE_THE_LANGUAGE_QUESTION,
		addOns: renamed(origin.addOns ?? {}),
		adopted: origin.adopted === "agents" || origin.adopted === "tools" ? origin.adopted : undefined,
		agents: Array.isArray(origin.agents)
			? origin.agents.filter((agent): agent is AgentTool => typeof agent === "string" && isAgentTool(agent))
			: ALL_AGENT_TOOLS,
	};
}

/** A game made before `--entities` became `--components` recorded the old name and value. */
function renamed(addOns: Partial<AddOnChoices>): Partial<AddOnChoices> {
	const { entities, ...rest } = addOns;
	if (entities === undefined || rest.components !== undefined) return addOns;
	return { ...rest, components: entities === "components" ? "flamework" : entities };
}

export function writeOrigin(dir: string, spec: GameSpec) {
	const file = path.join(dir, "package.json");
	const pkg = packageOf(dir) ?? {};
	// Keeps what else the game set there, such as the check rules it turned off (baseplate.rules).
	const kept = typeof pkg.baseplate === "object" && pkg.baseplate !== null ? pkg.baseplate : {};
	pkg.baseplate = {
		...kept,
		version: spec.version,
		language: spec.language,
		addOns: spec.choices,
		agents: spec.agents,
	};
	fs.writeFileSync(file, `${JSON.stringify(pkg, undefined, "\t")}\n`);
}

/** Moves the game's pin to `version`, touching only that text, where Renovate's rule finds it. */
export function pinVersion(dir: string, version: string) {
	const file = path.join(dir, "package.json");
	const text = fs.readFileSync(file, "utf8");
	const pinned = /("baseplate":\s*\{\s*"version":\s*")[^"]*(")/;
	if (pinned.test(text)) fs.writeFileSync(file, text.replace(pinned, `$1${version}$2`));
}

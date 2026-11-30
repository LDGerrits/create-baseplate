import fs from "node:fs";
import path from "node:path";
import { stringifyLike } from "../../base/json-text.ts";
import type { AddOnChoices } from "../add-ons/questions.ts";
import { type AgentTool, ALL_AGENT_TOOLS, isAgentTool } from "../agent-files/agent-tools.ts";
import type { GameSpec } from "./spec.ts";
import type { Start } from "./start.ts";

/**
 * What a game records in `.baseplate/project.json`: which create-baseplate made it, in which language
 * and with which add-ons, so a later update of the template can tell what the game started from. A game
 * from before the record moved there keeps it in package.json's `baseplate` field, which `sync` moves.
 */
export interface Origin {
	/** The game's name, which AGENTS.md and the README use. */
	name: string | undefined;
	version: string | undefined;
	language: string;
	/** Where it started; undefined for a project create-baseplate adopted. A record from before the question is a starter. */
	start: Start | undefined;
	addOns: Partial<AddOnChoices>;
	/** Set when create-baseplate was added to a project that existed already (`create-baseplate adopt`). */
	adopted: "agents" | "tools" | undefined;
	/** The coding agents it has settings for; every one for a game made before the question. */
	agents: AgentTool[];
}

/** Where the record is, from the game's root. */
export const RECORD_FILE = ".baseplate/project.json";

const LANGUAGE_BEFORE_THE_LANGUAGE_QUESTION = "typescript";

const readJson = (file: string): Record<string, unknown> | undefined => {
	try {
		const parsed: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
		return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: undefined;
	} catch {
		return undefined;
	}
};

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The game's record and where it is: `.baseplate/project.json`, else, in a game from before the record
 * moved out of package.json, that file's `baseplate` field (with the package's name, which the field
 * didn't hold). Undefined where the folder has neither.
 */
export function readRecord(dir: string): { record: Record<string, unknown>; legacy: boolean } | undefined {
	const record = readJson(path.join(dir, RECORD_FILE));
	if (record !== undefined) return { record, legacy: false };
	const pkg = readJson(path.join(dir, "package.json"));
	if (!isObject(pkg?.baseplate)) return undefined;
	return { record: { ...(typeof pkg.name === "string" ? { name: pkg.name } : {}), ...pkg.baseplate }, legacy: true };
}

/** The game's origin, or undefined when `dir` isn't a game create-baseplate made. */
export function readOrigin(dir: string): Origin | undefined {
	const read = readRecord(dir);
	if (read === undefined) return undefined;
	const origin = read.record as {
		name?: unknown;
		version?: string;
		language?: string;
		start?: unknown;
		addOns?: Partial<AddOnChoices>;
		adopted?: unknown;
		agents?: unknown;
	};
	return {
		name: typeof origin.name === "string" ? origin.name : undefined,
		version: origin.version,
		language: origin.language ?? LANGUAGE_BEFORE_THE_LANGUAGE_QUESTION,
		start: origin.start === "empty" ? "empty" : origin.adopted === undefined ? "starter" : undefined,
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

/** Writes the record in the file's own style when it exists, in tabs when it is new. */
export function writeRecord(dir: string, record: Record<string, unknown>) {
	const file = path.join(dir, RECORD_FILE);
	const original = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, stringifyLike(record, original));
}

export function writeOrigin(dir: string, spec: GameSpec) {
	// Keeps what else the game set there, such as the check rules it turned off (`rules`).
	const kept = readRecord(dir)?.record ?? {};
	writeRecord(dir, {
		...kept,
		name: spec.name,
		version: spec.version,
		language: spec.language,
		start: spec.start,
		// An empty project takes no add-ons, so it has none to record.
		...(spec.start === "starter" ? { addOns: spec.choices } : {}),
		agents: spec.agents,
	});
}

/** Moves the game's pin to `version`, touching only that text, where Renovate's rule finds it. */
export function pinVersion(dir: string, version: string) {
	const record = path.join(dir, RECORD_FILE);
	const file = fs.existsSync(record) ? record : path.join(dir, "package.json");
	if (!fs.existsSync(file)) return;
	const text = fs.readFileSync(file, "utf8");
	const pinned = file === record ? /("version":\s*")[^"]*(")/ : /("baseplate":\s*\{\s*"version":\s*")[^"]*(")/;
	if (pinned.test(text)) fs.writeFileSync(file, text.replace(pinned, `$1${version}$2`));
}

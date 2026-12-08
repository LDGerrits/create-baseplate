import fs from "node:fs";
import path from "node:path";
import { stringifyLike } from "../../base/json-text.ts";
import type { AddOnChoices } from "../add-ons/questions.ts";
import { type AgentTool, ALL_AGENT_TOOLS, isAgentTool } from "../agent-files/agent-tools.ts";
import type { GameSpec } from "./spec.ts";
import type { Start } from "./start.ts";

export interface Origin {
	name: string | undefined;
	version: string | undefined;
	language: string;
	start: Start | undefined;
	addOns: Partial<AddOnChoices>;
	adopted: "agents" | "tools" | undefined;
	agents: AgentTool[];
}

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

export function readRecord(dir: string): { record: Record<string, unknown>; legacy: boolean } | undefined {
	const record = readJson(path.join(dir, RECORD_FILE));
	if (record !== undefined) return { record, legacy: false };
	const pkg = readJson(path.join(dir, "package.json"));
	if (!isObject(pkg?.baseplate)) return undefined;
	return { record: { ...(typeof pkg.name === "string" ? { name: pkg.name } : {}), ...pkg.baseplate }, legacy: true };
}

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

function renamed(addOns: Partial<AddOnChoices>): Partial<AddOnChoices> {
	const { entities, ...rest } = addOns;
	if (entities === undefined || rest.components !== undefined) return addOns;
	return { ...rest, components: entities === "components" ? "flamework" : entities };
}

export function writeRecord(dir: string, record: Record<string, unknown>) {
	const file = path.join(dir, RECORD_FILE);
	const original = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, stringifyLike(record, original));
}

export function writeOrigin(dir: string, spec: GameSpec) {
	const kept = readRecord(dir)?.record ?? {};
	writeRecord(dir, {
		...kept,
		name: spec.name,
		version: spec.version,
		language: spec.language,
		start: spec.start,
		...(spec.start === "starter" ? { addOns: spec.choices } : {}),
		agents: spec.agents,
	});
}

export function pinVersion(dir: string, version: string) {
	const record = path.join(dir, RECORD_FILE);
	const file = fs.existsSync(record) ? record : path.join(dir, "package.json");
	if (!fs.existsSync(file)) return;
	const text = fs.readFileSync(file, "utf8");
	const pinned = file === record ? /("version":\s*")[^"]*(")/ : /("baseplate":\s*\{\s*"version":\s*")[^"]*(")/;
	if (pinned.test(text)) fs.writeFileSync(file, text.replace(pinned, `$1${version}$2`));
}

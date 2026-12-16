import fs from "node:fs";
import path from "node:path";
import { stringifyLike } from "../../base/json-text.ts";
import type { AddOnChoices } from "../add-ons/questions.ts";
import { type AgentTool, isAgentTool } from "../agent-files/agent-tools.ts";
import type { GameSpec } from "./spec.ts";
import type { Start } from "./start.ts";

export interface Origin {
	name: string | undefined;
	version: string;
	language: string;
	start: Start | undefined;
	addOns: Partial<AddOnChoices>;
	adopted: "agents" | "tools" | undefined;
	agents: AgentTool[];
}

export const RECORD_FILE = ".baseplate/project.json";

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

export const readRecord = (dir: string) => readJson(path.join(dir, RECORD_FILE));

export function readOrigin(dir: string): Origin | undefined {
	const record = readRecord(dir);
	if (record === undefined) return undefined;
	const origin = record as {
		name?: unknown;
		version?: string;
		language?: unknown;
		start?: unknown;
		addOns?: Partial<AddOnChoices>;
		adopted?: unknown;
		agents?: unknown;
	};
	if (typeof origin.version !== "string" || typeof origin.language !== "string" || !Array.isArray(origin.agents))
		return undefined;
	return {
		name: typeof origin.name === "string" ? origin.name : undefined,
		version: origin.version,
		language: origin.language,
		start: origin.start === "empty" || origin.start === "starter" ? origin.start : undefined,
		addOns: origin.addOns ?? {},
		adopted: origin.adopted === "agents" || origin.adopted === "tools" ? origin.adopted : undefined,
		agents: origin.agents.filter((agent): agent is AgentTool => typeof agent === "string" && isAgentTool(agent)),
	};
}

export function writeRecord(dir: string, record: Record<string, unknown>) {
	const file = path.join(dir, RECORD_FILE);
	const original = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, stringifyLike(record, original));
}

export function writeOrigin(dir: string, spec: GameSpec) {
	const kept = readRecord(dir) ?? {};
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
	const file = path.join(dir, RECORD_FILE);
	if (!fs.existsSync(file)) return;
	const text = fs.readFileSync(file, "utf8");
	fs.writeFileSync(file, text.replace(/("version":\s*")[^"]*(")/, `$1${version}$2`));
}

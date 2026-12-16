import fs from "node:fs";
import path from "node:path";

export const AGENT_TOOLS = [
	{ value: "claude", label: "Claude Code", commands: ["claude"] },
	{ value: "codex", label: "Codex", commands: ["codex"] },
	{ value: "cursor", label: "Cursor", commands: ["cursor", "cursor-agent"] },
	{ value: "copilot", label: "GitHub Copilot", commands: ["copilot"] },
	{ value: "gemini", label: "Gemini CLI", commands: ["gemini"] },
] as const;

export type AgentTool = (typeof AGENT_TOOLS)[number]["value"];

export const ALL_AGENT_TOOLS: AgentTool[] = AGENT_TOOLS.map((tool) => tool.value);

export const isAgentTool = (value: string): value is AgentTool => ALL_AGENT_TOOLS.includes(value as AgentTool);

/** Codex and Gemini CLI run a project's hooks only once the user approves them, and again after they change. */
export function hookApproval(agents: readonly AgentTool[]): string | undefined {
	const how = [
		...(agents.includes("codex") ? ["in Codex, trust them with /hooks"] : []),
		...(agents.includes("gemini") ? ["Gemini CLI asks when it first sees them"] : []),
	];
	if (how.length === 0) return undefined;
	return `The guard and the check run as the agents' hooks, which ${how.length > 1 ? "Codex and Gemini CLI run" : agents.includes("codex") ? "Codex runs" : "Gemini CLI runs"} only once you approve them, and again after they change: ${how.join("; ")}.`;
}

const FILES: Record<AgentTool, string[]> = {
	claude: [".claude"],
	codex: [".codex"],
	cursor: [".cursor"],
	copilot: [".github/hooks", ".github/instructions", ".github/workflows/copilot-setup-steps.yml"],
	gemini: [".gemini"],
};

export function removeAgentTools(dir: string, kept: readonly AgentTool[]) {
	const needsRules = kept.includes("codex") || kept.includes("gemini");
	for (const tool of ALL_AGENT_TOOLS.filter((tool) => !kept.includes(tool))) {
		for (const file of FILES[tool]) {
			const at = path.join(dir, file);
			if (tool === "claude" && needsRules) {
				for (const entry of fs.existsSync(at) ? fs.readdirSync(at) : []) {
					if (entry !== "rules") fs.rmSync(path.join(at, entry), { recursive: true, force: true });
				}
			} else fs.rmSync(at, { recursive: true, force: true });
		}
	}
}

export function parseAgentTools(value: string): AgentTool[] | string {
	if (value.trim() === "all") return ALL_AGENT_TOOLS;
	const names = value
		.split(",")
		.map((name) => name.trim().toLowerCase())
		.filter((name) => name !== "");
	const unknown = names.filter((name) => !isAgentTool(name));
	if (unknown.length > 0 || names.length === 0) {
		return `--agents takes a comma-separated list of ${ALL_AGENT_TOOLS.join(", ")}, or all${unknown.length > 0 ? `; not ${unknown.join(", ")}` : ""}.`;
	}
	return ALL_AGENT_TOOLS.filter((tool) => names.includes(tool));
}

// VS Code's Copilot Chat extension puts a `copilot` launcher on its terminals' PATH, whether Copilot is used or not.
const BUNDLED_LAUNCHERS = /[\\/]github\.copilot-chat[\\/]copilotCli[\\/]?$/i;

function onPath(command: string, env: NodeJS.ProcessEnv, platform: NodeJS.Platform): boolean {
	const dirs = (env.PATH ?? "").split(path.delimiter).filter((dir) => dir !== "" && !BUNDLED_LAUNCHERS.test(dir));
	const names = platform === "win32" ? [".exe", ".cmd", ".bat", ""].map((ext) => command + ext) : [command];
	return dirs.some((dir) => names.some((name) => fs.existsSync(path.join(dir, name))));
}

export function detectAgentTools(
	env: NodeJS.ProcessEnv = process.env,
	platform: NodeJS.Platform = process.platform,
): AgentTool[] {
	return AGENT_TOOLS.filter(
		(tool) =>
			tool.commands.some((command) => onPath(command, env, platform)) ||
			(tool.value === "claude" && env.CLAUDECODE === "1") ||
			(tool.value === "cursor" && env.CURSOR_TRACE_ID !== undefined),
	).map((tool) => tool.value);
}

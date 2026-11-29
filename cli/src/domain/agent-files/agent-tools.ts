import fs from "node:fs";
import path from "node:path";

/** The coding agents a game has settings for. AGENTS.md, `.agents/` and the hooks serve them all. */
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

/** Each tool's own files in a game, from its root. */
const FILES: Record<AgentTool, string[]> = {
	claude: [".claude"],
	codex: [".codex"],
	cursor: [".cursor"],
	copilot: [".github/hooks", ".github/instructions", ".github/workflows/copilot-setup-steps.yml"],
	gemini: [".gemini"],
};

/**
 * Removes the settings of the agent tools the game doesn't use. Codex and Gemini CLI read which
 * skill covers a file from Claude Code's path rules (`.claude/rules/`, through the edit hook), so a
 * game with either keeps those without the rest of Claude Code's settings.
 */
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

/** `--agents claude,cursor` (or `all`): the tools named, or why it can't be read. */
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

/** Whether a command is on the PATH, as a file the shell would find. */
function onPath(command: string, env: NodeJS.ProcessEnv, platform: NodeJS.Platform): boolean {
	const dirs = (env.PATH ?? "").split(path.delimiter).filter((dir) => dir !== "");
	const names = platform === "win32" ? [".exe", ".cmd", ".bat", ""].map((ext) => command + ext) : [command];
	return dirs.some((dir) => names.some((name) => fs.existsSync(path.join(dir, name))));
}

/** The agent tools installed here: their commands on the PATH, or the one running this. */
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

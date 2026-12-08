import fs from "node:fs";
import os from "node:os";
import spawn from "cross-spawn";
import { type AgentTool, detectAgentTools } from "../agent-files/agent-tools.ts";
import { hasGitIdentity } from "../game/git.ts";
import { findMise } from "../game/mise.ts";

export interface Host {
	platform: NodeJS.Platform;
	arch: string;
	env: NodeJS.ProcessEnv;
	home: string;
	nodeVersion: string;
	exists: (file: string) => boolean;
	readDir: (dir: string) => string[];
	isWsl: () => boolean;
	run: (command: string, args: string[], cwd?: string) => { status: number | null; stdout: string };
	findMise: () => { found: boolean; addedToPath?: string };
	hasGitIdentity: (dir: string) => boolean;
	agentTools: () => AgentTool[];
}

export const realHost: Host = {
	platform: process.platform,
	arch: process.arch,
	env: process.env,
	home: os.homedir(),
	nodeVersion: process.versions.node,
	exists: (file) => fs.existsSync(file),
	readDir: (dir) => {
		try {
			return fs.readdirSync(dir);
		} catch {
			return [];
		}
	},
	isWsl: () => {
		try {
			return /microsoft/i.test(fs.readFileSync("/proc/version", "utf8"));
		} catch {
			return false;
		}
	},
	run: (command, args, cwd) => {
		const result = spawn.sync(command, args, { cwd, encoding: "utf8" });
		return { status: result.status, stdout: `${result.stdout ?? ""}` };
	},
	findMise,
	hasGitIdentity: (dir) => hasGitIdentity(dir),
	agentTools: () => detectAgentTools(),
};

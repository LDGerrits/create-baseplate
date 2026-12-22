import { platformProblem } from "../../base/platform.ts";
import { AGENT_TOOLS, ALL_AGENT_TOOLS } from "../agent-files/agent-tools.ts";
import { miseInstallCommand } from "../game/mise.ts";
import { type Check, fail, ok, warn } from "./check.ts";
import type { Host } from "./host.ts";
import { studioChecks } from "./studio.ts";

const versionOf = (text: string) => /(\d+)\.(\d+)/.exec(text)?.slice(1).map(Number) ?? [];

export function nodeProblem(version: string, range: string): string | undefined {
	const [major = 0, minor = 0] = versionOf(version);
	const [needMajor, needMinor = 0] = range.startsWith(">=") ? versionOf(range) : [];
	if (needMajor === undefined || major > needMajor || (major === needMajor && minor >= needMinor)) return undefined;
	return `Node ${version} is too old: create-baseplate needs ${range.replace(">=", "")} or newer.`;
}

export const NODE_FIX = "Install the current Node from https://nodejs.org, then open a new terminal";

export function nodeCheck(host: Host, range: string): Check {
	const problem = nodeProblem(host.nodeVersion, range);
	return problem === undefined ? ok("node", `Node ${host.nodeVersion}`) : fail("node", problem, NODE_FIX);
}

export function platformCheck(host: Host): Check {
	const problem = platformProblem(host.platform, host.arch);
	if (problem === undefined) return ok("platform", `Platform: ${host.platform}-${host.arch}`);
	return fail("platform", problem, "Use Linux (or WSL) on x64, macOS on Apple silicon, or Windows on x64.");
}

/** Why `dir` is a slow place for a game: WSL reaches a Windows drive over a network protocol. */
export function windowsDriveProblem(host: Pick<Host, "isWsl">, dir: string): string | undefined {
	if (!/^\/mnt\/[a-z](\/|$)/.test(dir) || !host.isWsl()) return undefined;
	return `${dir} is on a Windows drive, where everything a game runs takes many times as long from WSL. Create it in one of WSL's own folders instead, such as ~/games.`;
}

function gitChecks(host: Host, dir: string): Check[] {
	const version = host.run("git", ["--version"]);
	if (version.status !== 0) {
		const install =
			host.platform === "win32"
				? "winget install Git.Git"
				: host.platform === "darwin"
					? "xcode-select --install"
					: "sudo apt-get install git (or your distribution's package manager)";
		return [fail("git", "git isn't installed.", install)];
	}
	return [
		ok("git", version.stdout.trim().replace(/^git version /, "git ")),
		host.hasGitIdentity(dir)
			? ok("git-identity", "git knows who commits")
			: warn(
					"git-identity",
					"git has no name and email, so it can't commit.",
					'git config --global user.name "Your Name" && git config --global user.email "you@example.com"',
				),
	];
}

export function miseCheck(host: Host): Check {
	const mise = host.findMise();
	if (!mise.found) {
		return fail(
			"mise",
			"mise isn't installed, so a game's tools can't be.",
			`${miseInstallCommand(host.platform)}, then open a new terminal`,
		);
	}
	const version = host.run("mise", ["--version"]).stdout.trim().split(/\s+/)[0];
	const label = `mise${version === undefined || version === "" ? "" : ` ${version}`}`;
	if (mise.addedToPath === undefined) return ok("mise", label);
	return warn(
		"mise",
		`${label} is installed in ${mise.addedToPath}, which this terminal doesn't search.`,
		host.platform === "win32"
			? "Open a new terminal"
			: `Add mise to your shell: echo 'eval "$(${mise.addedToPath}/mise activate bash)"' >> ~/.bashrc (zsh: ~/.zshrc), then open a new terminal`,
	);
}

export function agentCheck(host: Host): Check {
	const found = host.agentTools();
	if (found.length > 0) {
		const label = (value: string) => AGENT_TOOLS.find((tool) => tool.value === value)?.label ?? value;
		return ok("agents", `Agent tools: ${found.map(label).join(", ")}`);
	}
	return warn(
		"agents",
		`No coding agent found (${AGENT_TOOLS.map((tool) => tool.label).join(", ")}).`,
		`Install one; a game works without, and --agents ${ALL_AGENT_TOOLS.join(",")} sets up the files of all of them anyway`,
	);
}

export function machineChecks(host: Host, dir: string, nodeRange: string): Check[] {
	return [
		nodeCheck(host, nodeRange),
		platformCheck(host),
		...gitChecks(host, dir),
		miseCheck(host),
		agentCheck(host),
		...studioChecks(host),
	];
}

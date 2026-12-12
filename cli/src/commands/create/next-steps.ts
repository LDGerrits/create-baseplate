import path from "node:path";
import * as p from "@clack/prompts";
import pc from "picocolors";
import { logger } from "../../base/logger.ts";
import { playCommand } from "../../domain/game/play-command.ts";

export interface NextStepsState {
	installed: boolean;
	setup: string;
	commit: boolean;
	identity?: boolean;
	place: string;
}

const quoted = (text: string) => (/^[\w./@+-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`);

/** A build that npm didn't install, such as a checkout's, isn't what `npx create-baseplate` would fetch. */
export function setupCommand(
	version: string,
	cli = process.argv[1] ?? "",
	agent = process.env.npm_config_user_agent ?? "",
): string {
	if (!/[/\\]node_modules[/\\]/.test(cli)) return `node ${quoted(cli)} setup`;
	return `${agent.startsWith("pnpm") ? "pnpm dlx" : "npx"} create-baseplate@${version} setup`;
}

// For a person; the JSON result lists the commands alone.
const explained = (step: string) => {
	if (/^mise run play /.test(step)) return `${pc.cyan(step)}  ${pc.dim("play it now, without Studio")}`;
	if (/^mise run dev\b/.test(step)) return `${pc.cyan(step)}  ${pc.dim("or in Studio, updating as you code")}`;
	return pc.cyan(step);
};

export function nextSteps(dir: string, state: NextStepsState): string[] {
	const nearby = path.relative(process.cwd(), dir);
	// A path that climbs out of the current folder reads better in full.
	const relative = nearby.startsWith("..") ? path.resolve(dir) : nearby;
	const identity =
		state.identity === false
			? ['git config --global user.name "Your Name"', "git config --global user.email you@example.com"]
			: [];
	const dev = state.place === "" ? "mise run dev" : `mise run dev ${state.place}`;
	return [
		...(relative === "" ? [] : [`cd ${quoted(relative)}`]),
		...identity,
		...(state.installed
			? [
					// A commit runs the check, so it is only left to run when creating couldn't commit.
					...(state.commit
						? ['git add --all && git commit --message "Initial commit from create-baseplate"', "mise run check"]
						: []),
					playCommand(state.place),
				]
			: [state.setup]),
		dev,
	];
}

export function showNextSteps(dir: string, state: NextStepsState, version: string) {
	p.note(nextSteps(dir, state).map(explained).join("\n"), "Next steps");
	p.outro(
		`Open the folder with your coding agent: AGENTS.md tells it how the project works. ${pc.dim(`create-baseplate ${version}`)}`,
	);
}

export function logNextSteps(dir: string, state: NextStepsState) {
	logger.info(`\n${pc.bold("Next steps:")}`);
	for (const step of nextSteps(dir, state)) logger.info(`  ${explained(step)}`);
	logger.info(`\nOpen the folder with your coding agent: AGENTS.md tells it how the project works.`);
}

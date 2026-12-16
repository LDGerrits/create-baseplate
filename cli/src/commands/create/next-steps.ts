import path from "node:path";
import * as p from "@clack/prompts";
import pc from "picocolors";
import { cliCommand, shellWord } from "../../base/cli-command.ts";
import { logger } from "../../base/logger.ts";
import { playCommand } from "../../domain/game/play-command.ts";

export interface NextStepsState {
	installed: boolean;
	setup: string;
	commit: boolean;
	identity?: boolean;
	place: string;
}

/** The game pins the version that made it, which its setup runs. */
export const setupCommand = (version: string, cli?: string, agent?: string) => cliCommand("setup", version, cli, agent);

// For a person; the JSON result lists the commands alone.
export const explained = (step: string, _: number, steps: string[]) => {
	const play = /^mise run play /;
	if (play.test(step)) return `${pc.cyan(step)}  ${pc.dim("play it now, without Studio")}`;
	if (/^mise run dev\b/.test(step)) {
		const how = steps.some((one) => play.test(one)) ? "or in Studio" : "play it in Studio";
		return `${pc.cyan(step)}  ${pc.dim(`${how}, updating as you code`)}`;
	}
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
		...(relative === "" ? [] : [`cd ${shellWord(relative)}`]),
		...identity,
		...(state.installed
			? [
					// A commit runs the check, so it is only left to run when creating couldn't commit.
					...(state.commit
						? ["git add --all", 'git commit --message "Initial commit from create-baseplate"', "mise run check"]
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
	for (const step of nextSteps(dir, state).map(explained)) logger.info(`  ${step}`);
	logger.info(`\nOpen the folder with your coding agent: AGENTS.md tells it how the project works.`);
}

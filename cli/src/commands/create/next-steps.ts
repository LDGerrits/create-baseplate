import path from "node:path";
import * as p from "@clack/prompts";
import pc from "picocolors";
import { logger } from "../../base/logger.ts";

export interface NextStepsState {
	installed: boolean;
	version: string;
	commit: boolean;
	identity?: boolean;
	place: string;
}

const quoted = (text: string) => (/^[\w./@+-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`);

export function nextSteps(dir: string, state: NextStepsState): string[] {
	const relative = path.relative(process.cwd(), dir);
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
					...(state.commit ? ['git add --all && git commit --message "Initial commit from create-baseplate"'] : []),
					"mise run check",
				]
			: [`npx create-baseplate@${state.version} setup`]),
		dev,
	];
}

export function showNextSteps(dir: string, state: NextStepsState, version: string) {
	p.note(
		nextSteps(dir, state)
			.map((step) => pc.cyan(step))
			.join("\n"),
		"Next steps",
	);
	p.outro(
		`Open the folder with your coding agent: AGENTS.md tells it how the project works. ${pc.dim(`create-baseplate ${version}`)}`,
	);
}

export function logNextSteps(dir: string, state: NextStepsState) {
	logger.info(`\n${pc.bold("Next steps:")}`);
	for (const step of nextSteps(dir, state)) logger.info(`  ${pc.cyan(step)}`);
	logger.info(`\nOpen the folder with your coding agent: AGENTS.md tells it how the project works.`);
}

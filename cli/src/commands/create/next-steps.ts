import path from "node:path";
import * as p from "@clack/prompts";
import pc from "picocolors";
import { logger } from "../../base/logger.ts";

export interface NextStepsState {
	/** The tools and packages are installed. */
	installed: boolean;
	/** The add-ons changed the packages, which the template's lockfile doesn't list yet. */
	packagesChanged: boolean;
	/** The add-ons brought tools, which the template's mise.lock doesn't record yet. */
	toolsChanged: boolean;
	/** The first commit waits for the install, so the lockfiles it holds match package.json and mise.toml. */
	commit: boolean;
	/** The first commit waits for git to know who commits. */
	identity?: boolean;
	/** In a multi-place game, the place Studio commands name. */
	place: string;
}

const quoted = (text: string) => (/^[\w./@+-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`);

export function nextSteps(dir: string, state: NextStepsState): string[] {
	const relative = path.relative(process.cwd(), dir);
	return [
		...(relative === "" ? [] : [`cd ${quoted(relative)}`]),
		...(state.installed
			? []
			: [
					...(state.toolsChanged ? ["mise lock"] : []),
					"mise install",
					// A plain `pnpm install` adds the add-ons' packages to the lockfile; CI's frozen install wouldn't.
					...(state.packagesChanged ? ["mise exec -- pnpm install --no-frozen-lockfile"] : []),
					"mise run install",
				]),
		...(state.identity === false
			? ['git config --global user.name "Your Name"', "git config --global user.email you@example.com"]
			: []),
		...(state.commit ? ['git add --all && git commit --message "Initial commit from create-baseplate"'] : []),
		"mise run check",
		state.place === "" ? "mise run dev" : `mise run dev ${state.place}`,
	];
}

/** The next steps inside the prompt's frame, closing it, for a person at a terminal. */
export function showNextSteps(dir: string, state: NextStepsState, version: string) {
	const mise = state.installed
		? []
		: ["", pc.dim("mise installs every tool the project pins: https://mise.jdx.dev/getting-started.html")];
	p.note([...nextSteps(dir, state).map((step) => pc.cyan(step)), ...mise].join("\n"), "Next steps");
	p.outro(
		`Open the folder with your coding agent: AGENTS.md tells it how the project works. ${pc.dim(`create-baseplate ${version}`)}`,
	);
}

export function logNextSteps(dir: string, state: NextStepsState) {
	logger.info(`\n${pc.bold("Next steps:")}`);
	for (const step of nextSteps(dir, state)) logger.info(`  ${pc.cyan(step)}`);
	logger.info(`\nOpen the folder with your coding agent: AGENTS.md tells it how the project works.`);
	if (!state.installed)
		logger.info(`mise installs every tool the project pins: https://mise.jdx.dev/getting-started.html`);
}

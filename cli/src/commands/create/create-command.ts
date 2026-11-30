import * as p from "@clack/prompts";
import pc from "picocolors";
import { logger, logToStderr, printJsonError } from "../../base/logger.ts";
import { progress } from "../../base/progress.ts";
import type { Language } from "../../domain/add-ons/language.ts";
import { isMultiPlace } from "../../domain/add-ons/questions.ts";
import type { AdoptRequest } from "../../domain/adopt/adopt.ts";
import { recordAgentFiles } from "../../domain/agent-files/agent-files.ts";
import { commitAll, hasGitIdentity, initGit } from "../../domain/game/git.ts";
import { installDependencies } from "../../domain/game/install-dependencies.ts";
import { findMise, installMise, miseInstallCommand, noMiseMessage } from "../../domain/game/mise.ts";
import { type Rendered, renderGame } from "../../domain/game/render.ts";
import { PLACES } from "../../domain/places/place-steps.ts";
import { logNextSteps, nextSteps, showNextSteps } from "./next-steps.ts";
import { runCli } from "./options.ts";
import { type Commit, firstCommit, type Git, type Install } from "./outcome.ts";

let json = false;

/** `create-baseplate [folder]`: asks what to create, unless the flags say, and creates the game. */
export async function runCreate(version: string, keepToolingTests: boolean): Promise<AdoptRequest | undefined> {
	try {
		return await create(version, keepToolingTests);
	} catch (error) {
		if (json) printJsonError(error instanceof Error ? error.message : String(error));
		logger.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
		process.exit(1);
	}
}

/** Creates the game, or hands back the request to add Baseplate to the project the folder already holds. */
async function create(version: string, keepToolingTests: boolean): Promise<AdoptRequest | undefined> {
	const options = await runCli(version);
	if (options === undefined) return;
	if ("adoption" in options) return options;
	json = options.json;
	if (options.json) logToStderr();
	const fail = (message: string): never => {
		if (options.json) printJsonError(message);
		else logger.error(message);
		process.exit(1);
	};

	let rendered: Rendered;
	try {
		const spec = {
			name: options.name,
			language: options.language,
			start: options.start,
			choices: options.addOns,
			agents: options.agents,
			version,
		};
		rendered = renderGame(options.dir, spec, { keepToolingTests });
	} catch (error) {
		return fail(error instanceof Error ? error.message : String(error));
	}
	const { replaced, stale } = rendered;
	recordAgentFiles(options.dir, version);
	const place = isMultiPlace(options.addOns) ? (PLACES[0] ?? "") : "";
	const framed = !options.json && process.stdout.isTTY === true;
	if (framed) p.log.success(`Created ${options.name} in ${options.dir}`);
	else logger.success(`Created ${options.name} in ${options.dir}`);

	const git = makeRepo(options.dir, options.git);
	const install = await installGame(options.dir, options, stale.tools);
	const plan = firstCommit(git, install, stale, git.state !== "repo" || hasGitIdentity(options.dir));
	const commit: Commit = plan.state === "now" ? await commitGame(options.dir, plan.checked, options.json) : plan;

	const warnings = [
		...(replaced.length > 0
			? [`Replaced ${replaced.join(", ")} with the template's; git history still has the originals.`]
			: []),
		...(git.state === "skipped" ? [git.reason] : []),
		...(install.state === "failed" ? [install.error] : []),
		...(install.state === "no-mise" ? [noMiseMessage()] : []),
		...(install.state === "installed" && install.addedToPath !== undefined
			? [
					`mise is in ${install.addedToPath}, which isn't on your PATH yet: add it (https://mise.jdx.dev/getting-started.html), then open a new terminal for the next steps.`,
				]
			: []),
		...(commit.state === "no-identity"
			? [
					"Nothing is committed yet: git doesn't know your name and email, which every commit records. Set them (the next steps show how), then commit.",
				]
			: []),
		...(commit.state === "waiting"
			? [`Nothing is committed yet: ${commit.unlocked.join(", and ")}. Run the next steps, then commit.`]
			: []),
	];
	for (const warning of warnings) (framed ? p.log.warn : logger.warn)(warning);
	const failure =
		commit.state === "failed"
			? `The first commit failed, so the game is created in ${options.dir} but nothing is committed. Its commit hook runs the game's check; fix what this reports (\`mise run check\` in the folder shows it again), then commit:\n${commit.error}`
			: undefined;
	const installed = install.state === "installed";
	const steps = {
		installed,
		packagesChanged: stale.packages,
		toolsChanged: stale.tools,
		commit: commit.state === "waiting" || commit.state === "failed" || commit.state === "no-identity",
		identity: commit.state !== "no-identity",
		place,
	};
	if (options.json) {
		console.log(
			JSON.stringify({
				ok: failure === undefined,
				...(failure === undefined ? {} : { created: true, error: failure }),
				name: options.name,
				dir: options.dir,
				git: git.state === "repo",
				committed: commit.state === "committed",
				checked: commit.state === "committed" && commit.checked,
				installed,
				language: options.language,
				start: options.start,
				addOns: options.addOns,
				agents: options.agents,
				warnings,
				nextSteps: nextSteps(options.dir, steps),
			}),
		);
	} else {
		if (failure !== undefined) (framed ? p.log.error : logger.error)(failure);
		if (framed) showNextSteps(options.dir, steps, version);
		else {
			logNextSteps(options.dir, steps);
			logger.info(pc.dim(`create-baseplate ${version}`));
		}
	}
	if (failure !== undefined) process.exitCode = 1;
	return undefined;
}

function makeRepo(dir: string, wanted: boolean): Git {
	if (!wanted) return { state: "off" };
	const reason = initGit(dir);
	return reason === undefined ? { state: "repo" } : { state: "skipped", reason };
}

async function installGame(
	dir: string,
	options: { install: boolean; json: boolean; ask: boolean; language: Language },
	lock: boolean,
): Promise<Install> {
	if (!options.install) return { state: "off" };
	let mise = findMise();
	if (!mise.found && options.ask) mise = await offerMise(dir);
	if (!mise.found) return { state: "no-mise" };
	const spinner = progress(options.json);
	spinner.start("Installing the tools and packages with mise");
	const error = await installDependencies(dir, lock, options.language, (step) => spinner.message(step));
	spinner.stop(error === undefined ? "Installed the tools and packages" : "Install failed");
	if (error !== undefined) return { state: "failed", error };
	return mise.addedToPath === undefined
		? { state: "installed" }
		: { state: "installed", addedToPath: mise.addedToPath };
}

/** mise installs every tool a game pins; without it a beginner stops here, so the prompt offers its installer. */
async function offerMise(dir: string): Promise<ReturnType<typeof findMise>> {
	const answer = await p.confirm({
		message: `The game's tools install with mise, which isn't installed. Install it now? (${miseInstallCommand()})`,
	});
	if (p.isCancel(answer) || !answer) return { found: false };
	const spinner = p.spinner();
	spinner.start("Installing mise");
	const error = await installMise(dir);
	spinner.stop(error === undefined ? "Installed mise" : "Installing mise failed");
	if (error !== undefined) {
		p.log.warn(error);
		return { found: false };
	}
	const mise = findMise();
	if (!mise.found)
		p.log.warn("The installer finished, but mise isn't where it puts it: https://mise.jdx.dev/getting-started.html");
	return mise;
}

async function commitGame(dir: string, checked: boolean, json: boolean): Promise<Commit> {
	const spinner = progress(json || !checked);
	spinner.start("Making the first commit; its hook runs the game's check");
	const error = await commitAll(dir, "Initial commit from create-baseplate");
	spinner.stop(error === undefined ? "Made the first commit; the check passed" : "The first commit failed");
	return error === undefined ? { state: "committed", checked } : { state: "failed", error };
}

import fs from "node:fs";
import path from "node:path";
import * as p from "@clack/prompts";
import pc from "picocolors";
import { whenStopped } from "../../base/interrupt.ts";
import { logger, logToStderr, printJsonError } from "../../base/logger.ts";
import { progress } from "../../base/progress.ts";
import type { Language } from "../../domain/add-ons/language.ts";
import type { AdoptRequest } from "../../domain/adopt/adopt.ts";
import { recordAgentFiles } from "../../domain/agent-files/agent-files.ts";
import { hookApproval } from "../../domain/agent-files/agent-tools.ts";
import { realHost } from "../../domain/doctor/host.ts";
import { windowsDriveProblem } from "../../domain/doctor/machine.ts";
import { commitAll, hasGitIdentity, initGit } from "../../domain/game/git.ts";
import { installDependencies } from "../../domain/game/install-dependencies.ts";
import { findMise, noMiseMessage } from "../../domain/game/mise.ts";
import { offerMise } from "../../domain/game/offer-mise.ts";
import { startPlace } from "../../domain/game/play-command.ts";
import { renderGame } from "../../domain/game/render.ts";
import { intoFolder } from "../../domain/game/stage.ts";
import { logNextSteps, nextSteps, setupCommand, showNextSteps } from "./next-steps.ts";
import { runCli } from "./options.ts";
import { type Commit, firstCommit, type Git, type Install } from "./outcome.ts";

let json = false;

export async function runCreate(
	version: string,
	keepToolingTests: boolean,
	otherCommands: string,
): Promise<AdoptRequest | undefined> {
	try {
		return await create(version, keepToolingTests, otherCommands);
	} catch (error) {
		if (json) printJsonError(error instanceof Error ? error.message : String(error));
		logger.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
		process.exit(1);
	}
}

async function create(
	version: string,
	keepToolingTests: boolean,
	otherCommands: string,
): Promise<AdoptRequest | undefined> {
	const options = await runCli(version, otherCommands);
	if ("adoption" in options) return options;
	json = options.json;
	if (options.json) logToStderr();
	const fail = (message: string): never => {
		if (options.json) printJsonError(message);
		else logger.error(message);
		process.exit(1);
	};

	const framed = !options.json && process.stdout.isTTY === true;
	// Before the install, which is where the time goes.
	const slow = [windowsDriveProblem(realHost, options.dir) ?? []].flat();
	for (const problem of slow) (framed ? p.log.warn : logger.warn)(problem);

	let replaced: string[];
	try {
		const spec = {
			name: options.name,
			language: options.language,
			start: options.start,
			choices: options.addOns,
			agents: options.agents,
			version,
		};
		replaced = intoFolder(options.dir, (staging) => renderGame(staging, spec, { keepToolingTests }));
	} catch (error) {
		return fail(error instanceof Error ? error.message : String(error));
	}
	recordAgentFiles(options.dir, options.language, version);
	const place = startPlace(options.addOns);
	if (framed) p.log.success(`Created ${options.name} in ${options.dir}`);
	else logger.success(`Created ${options.name} in ${options.dir}`);

	whenStopped(() => {
		const error = `Stopped before the game was ready. It is in ${options.dir}, and the next steps finish it.`;
		const left = { installed: false, setup: setupCommand(version), commit: true, place };
		if (options.json) {
			const steps = nextSteps(options.dir, left);
			console.log(JSON.stringify({ ok: false, created: true, error, dir: options.dir, nextSteps: steps }));
		} else {
			logger.error(error);
			logNextSteps(options.dir, left);
		}
	});
	const git = makeRepo(options.dir, options.git);
	const install = await installGame(options.dir, options);
	const has = (file: string) => fs.existsSync(path.join(options.dir, file));
	const hasLockfile = !has("package.json") || has("pnpm-lock.yaml");
	const plan = firstCommit(git, install, hasLockfile, git.state !== "repo" || hasGitIdentity(options.dir));
	const commit: Commit = plan.state === "now" ? await commitGame(options.dir, plan.checked, options.json) : plan;

	const warnings = [
		...(replaced.length > 0
			? [`Replaced ${replaced.join(", ")} with the template's; git history still has the originals.`]
			: []),
		...(git.state === "skipped" ? [git.reason] : []),
		...(install.state === "no-mise" ? [noMiseMessage()] : []),
		...(install.state === "installed" && install.addedToPath !== undefined
			? [
					`mise is in ${install.addedToPath}, which isn't on your PATH yet: add it (https://mise.jdx.dev/getting-started.html), then open a new terminal for the next steps.`,
				]
			: []),
		...(commit.state === "no-identity"
			? [
					"Nothing is committed yet: git doesn't know your name and email, which every commit records. The next steps set them.",
				]
			: []),
		...(commit.state === "no-lockfile"
			? [
					"Nothing is committed yet: pnpm-lock.yaml doesn't list the packages until `pnpm install`. The next steps bring them in and commit.",
				]
			: []),
		...[hookApproval(options.agents) ?? []].flat(),
	];
	for (const warning of warnings) (framed ? p.log.warn : logger.warn)(warning);
	const failure =
		commit.state === "failed"
			? `The first commit failed, so the game is created in ${options.dir} but nothing is committed. Its commit hook runs the game's check; fix what this reports (\`mise run check\` in the folder shows it again), then commit:\n${commit.error}`
			: install.state === "failed"
				? `The install failed, so the game is created in ${options.dir} but can't run yet. The next steps finish it:\n${install.error}`
				: undefined;
	const installed = install.state === "installed";
	const steps = {
		installed,
		setup: setupCommand(version),
		commit: commit.state === "no-lockfile" || commit.state === "failed" || commit.state === "no-identity",
		identity: commit.state !== "no-identity",
		place,
	};
	if (options.json) {
		console.log(
			JSON.stringify({
				ok: failure === undefined,
				...(failure === undefined ? {} : { created: true, error: failure }),
				version,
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
				warnings: [...slow, ...warnings],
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
): Promise<Install> {
	if (!options.install) return { state: "off" };
	let mise = findMise();
	if (!mise.found && options.ask) mise = await offerMise(dir);
	if (!mise.found) return { state: "no-mise" };
	const spinner = progress(options.json);
	spinner.start("Installing the tools and packages with mise");
	const error = await installDependencies(dir, options.language, { onStep: (step) => spinner.message(step) });
	spinner.stop(error === undefined ? "Installed the tools and packages" : "Install failed");
	if (error !== undefined) return { state: "failed", error };
	return mise.addedToPath === undefined
		? { state: "installed" }
		: { state: "installed", addedToPath: mise.addedToPath };
}

async function commitGame(dir: string, checked: boolean, json: boolean): Promise<Commit> {
	const spinner = progress(json || !checked);
	spinner.start("Making the first commit; its hook runs the game's check");
	const error = await commitAll(dir, "Initial commit from create-baseplate");
	spinner.stop(error === undefined ? "Made the first commit; the check passed" : "The first commit failed");
	return error === undefined ? { state: "committed", checked } : { state: "failed", error };
}

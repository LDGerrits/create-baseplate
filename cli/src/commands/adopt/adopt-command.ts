import path from "node:path";
import * as p from "@clack/prompts";
import { Command, CommanderError } from "commander";
import pc from "picocolors";
import { logger, logToStderr, printJsonError } from "../../base/logger.ts";
import { run } from "../../base/run.ts";
import {
	type Adopted,
	type AdoptRequest,
	adoptionProblem,
	adoptProject,
	configuredLinters,
	hasInstallTask,
} from "../../domain/adopt/adopt.ts";
import { detectProject } from "../../domain/adopt/detect.ts";
import { isMiseInstalled } from "../../domain/game/install-dependencies.ts";

/** `create-baseplate adopt [dir]`: adds Baseplate to the Roblox project already in `dir`. */
export async function runAdopt(version: string, argv: string[]): Promise<number> {
	const program = new Command("create-baseplate adopt")
		.description("Add Baseplate's tools and agent setup to an existing Rojo project, leaving its code as it is")
		.argument("[dir]", "the project's folder", ".")
		.option("--tools-only", "add mise and the check, without AGENTS.md, the hooks or Studio's MCP", false)
		.option("--no-install", "don't install the tools (mise lock, mise install, mise run install)")
		.option("--json", "print one JSON result on stdout, for agents and scripts", false)
		.exitOverride();
	try {
		program.parse(argv, { from: "user" });
	} catch (error) {
		if (!(error instanceof CommanderError)) throw error;
		if (error.exitCode !== 0 && argv.includes("--json")) printJsonError(error.message);
		return error.exitCode;
	}
	const flags = program.opts<{ toolsOnly: boolean; install: boolean; json: boolean }>();
	return adopt(version, {
		dir: path.resolve(program.args[0] ?? "."),
		adoption: flags.toolsOnly ? "tools" : "agents",
		install: flags.install,
		json: flags.json,
	});
}

const INSTALL_STEPS: [string, string[]][] = [
	["Trusting the project's mise.toml", ["trust", "--quiet", "."]],
	["Locking the tools' checksums", ["lock"]],
	["Installing the tools", ["install"]],
];

/** Adds Baseplate to the project in `options.dir`, installs and says what's next. Returns the exit code. */
export async function adopt(version: string, options: AdoptRequest): Promise<number> {
	if (options.json) logToStderr();
	const fail = (message: string) => {
		if (options.json) printJsonError(message);
		else logger.error(message);
		return 1;
	};
	const project = detectProject(options.dir);
	if (project === undefined) {
		return fail(
			`${options.dir} holds no Roblox project (no *.project.json, rokit.toml, aftman.toml, foreman.toml or wally.toml). To start one, run create-baseplate with a new folder.`,
		);
	}
	const problem = adoptionProblem(project);
	if (problem !== undefined) return fail(`${options.dir} holds a Roblox project, but: ${problem}`);
	const name = project.name ?? path.basename(options.dir);
	let adopted: Adopted;
	try {
		adopted = adoptProject(options.dir, project, { name, adoption: options.adoption, version });
	} catch (error) {
		return fail(error instanceof Error ? error.message : String(error));
	}

	let installError: string | undefined;
	let installed = false;
	if (options.install && isMiseInstalled()) {
		const spinner = options.json ? undefined : p.spinner();
		spinner?.start("Installing the tools with mise");
		const hasInstall = hasInstallTask(project, options.adoption);
		for (const [step, args] of [
			...INSTALL_STEPS,
			...(hasInstall ? [["Setting up", ["run", "install"]] as [string, string[]]] : []),
		]) {
			spinner?.message(step);
			const error = await run("mise", args, options.dir);
			if (error !== undefined) {
				installError = `mise ${args.join(" ")} failed:\n${error}`;
				break;
			}
		}
		installed = installError === undefined;
		spinner?.stop(installed ? "Installed the tools" : "Install failed");
	}

	const warnings = [
		...adopted.clashes.map(
			(file) =>
				`${file} was already there, so Baseplate's version is beside it as ${file}.baseplate-new: merge what you want of it, then delete it.`,
		),
		...(project.sources.length === 0 && configuredLinters(project).length > 0
			? [
					`create-baseplate found none of the project's code to lint (${project.language === "typescript" ? "no src/ folder" : `${project.projectFile} maps no folder or Luau file of it`}), so the check doesn't run ${configuredLinters(project).join(" or ")}: add their steps to the check task in mise.toml.`,
				]
			: []),
		...(project.language !== "typescript" || project.node?.eslintProblem === undefined
			? []
			: [project.node.eslintProblem]),
		...(project.manager?.skipped.map(
			(skipped) => `${project.manager?.file} pins ${skipped}, so mise.toml doesn't: pin it there by hand.`,
		) ?? []),
		...(installError === undefined ? [] : [installError]),
		...(options.install && !isMiseInstalled()
			? ["mise isn't installed, so nothing was installed: https://mise.jdx.dev/getting-started.html"]
			: []),
	];
	const nextSteps = [
		...(installed
			? []
			: [
					"mise trust && mise lock && mise install",
					...(hasInstallTask(project, options.adoption) ? ["mise run install"] : []),
				]),
		"mise run check",
		'git add -A && git commit -m "Add Baseplate"',
	];
	if (options.json) {
		console.log(
			JSON.stringify({
				ok: true,
				dir: options.dir,
				adoption: options.adoption,
				projectFile: project.projectFile,
				imported: project.manager?.file,
				added: adopted.added,
				clashes: adopted.clashes,
				installed,
				warnings,
				nextSteps,
			}),
		);
		return 0;
	}
	logger.success(
		`Added Baseplate's ${options.adoption === "agents" ? "tools and agent setup" : "tools"} to ${options.dir}${project.manager === undefined ? "" : `, with ${project.manager.file}'s pins`}`,
	);
	for (const warning of warnings) logger.warn(warning);
	logger.info(`Next:\n${nextSteps.map((step) => `  ${pc.cyan(step)}`).join("\n")}`);
	logger.info(pc.dim(`create-baseplate ${version}`));
	return 0;
}

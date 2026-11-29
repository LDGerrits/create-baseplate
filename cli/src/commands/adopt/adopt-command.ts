import path from "node:path";
import * as p from "@clack/prompts";
import { Command, CommanderError } from "commander";
import spawn from "cross-spawn";
import pc from "picocolors";
import { logger, logToStderr, printJsonError } from "../../base/logger.ts";
import { run } from "../../base/run.ts";
import {
	type Adopted,
	type AdoptRequest,
	adoptionProblem,
	adoptProject,
	asAdopted,
	checkSummary,
	configuredLinters,
	hasInstallTask,
	placeToAdopt,
	templatePin,
} from "../../domain/adopt/adopt.ts";
import { detectProject } from "../../domain/adopt/detect.ts";
import { type Extracted, extractPlace, type Run } from "../../domain/adopt/place.ts";
import { isMiseInstalled } from "../../domain/game/install-dependencies.ts";

/** `create-baseplate adopt [dir]`: adds Baseplate to the Roblox project already in `dir`. */
export async function runAdopt(version: string, argv: string[]): Promise<number> {
	const program = new Command("create-baseplate adopt")
		.description(
			"Add Baseplate's tools and agent setup to an existing Rojo project, leaving its code as it is, or make one from a place saved in Studio",
		)
		.argument("[dir]", "the project's folder", ".")
		.option("--tools-only", "add mise and the check, without AGENTS.md, the hooks or Studio's MCP", false)
		.option(
			"--place <file>",
			"the saved place (.rbxl) to make the project from, in a folder with several and no project file",
		)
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
	const flags = program.opts<{ toolsOnly: boolean; install: boolean; json: boolean; place?: string }>();
	return adopt(version, {
		dir: path.resolve(program.args[0] ?? "."),
		place: flags.place,
		adoption: flags.toolsOnly ? "tools" : "agents",
		install: flags.install,
		json: flags.json,
	});
}

/**
 * Runs a tool through mise in the project's folder: its own Rojo, which mise installed, or a tool at
 * a version given as `tool@version`, which the project doesn't pin.
 */
const miseTool =
	(dir: string, tool: string, bin: string): Run =>
	(args) => {
		const result = spawn.sync("mise", ["exec", ...(tool === bin ? [] : [tool]), "--", bin, ...args], {
			cwd: dir,
			encoding: "utf8",
			maxBuffer: 256 * 1024 * 1024,
		});
		const status = result.status ?? 1;
		return { status, output: status === 0 ? result.stdout : `${result.stdout}${result.stderr}` };
	};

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
	const detected = detectProject(options.dir);
	if (detected === undefined) {
		return fail(
			`${options.dir} holds no Roblox project (no *.project.json, rokit.toml, aftman.toml, foreman.toml or wally.toml). To start one, run create-baseplate with a new folder.`,
		);
	}
	const problem = adoptionProblem(detected, options.place, options.dir);
	if (problem !== undefined) return fail(`${options.dir} holds a Roblox project, but: ${problem}`);
	const place = placeToAdopt(detected, options.place);
	if (place !== undefined && !(options.install && isMiseInstalled())) {
		return fail(
			`Making a Rojo project from ${place} needs Rojo, which mise installs: ${options.install ? "install mise (https://mise.jdx.dev/getting-started.html)" : "run adopt without --no-install"}.`,
		);
	}
	const project = asAdopted(detected, options.place);
	const name = project.name ?? path.basename(options.dir);
	let adopted: Adopted;
	try {
		adopted = adoptProject(options.dir, project, { name, adoption: options.adoption, version });
	} catch (error) {
		return fail(error instanceof Error ? error.message : String(error));
	}

	let installError: string | undefined;
	let installed = false;
	let extracted: Extracted | undefined;
	let extractError: string | undefined;
	if (options.install && isMiseInstalled()) {
		const spinner = options.json ? undefined : p.spinner();
		spinner?.start("Installing the tools with mise");
		const step = async (message: string, args: string[]) => {
			if (installError !== undefined) return;
			spinner?.message(message);
			const error = await run("mise", args, options.dir);
			if (error !== undefined) installError = `mise ${args.join(" ")} failed:\n${error}`;
		};
		for (const [message, args] of INSTALL_STEPS) await step(message, args);
		if (place !== undefined && installError === undefined) {
			spinner?.message(`Writing ${place}'s scripts into src/`);
			try {
				extracted = extractPlace(options.dir, place, {
					rojo: miseTool(options.dir, "rojo", "rojo"),
					// Lune reads the place to list its scripts; the template's version, run once.
					lune: miseTool(options.dir, `github:lune-org/lune@${templatePin("lune-org/lune") ?? "latest"}`, "lune"),
				});
			} catch (error) {
				extractError = error instanceof Error ? error.message : String(error);
			}
		}
		if (extractError === undefined && hasInstallTask(project, options.adoption)) {
			await step("Setting up", ["run", "install"]);
		}
		installed = installError === undefined && extractError === undefined;
		spinner?.stop(installed ? "Installed the tools" : "Install failed");
	}
	if (place !== undefined && extracted === undefined) {
		return fail(
			`Baseplate's files are in ${options.dir}, but making the Rojo project from ${place} failed, so the project has no project file yet. ${extractError ?? installError ?? ""}\nFix that, then run create-baseplate adopt again.`,
		);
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
		...placeWarnings(place, extracted),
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
				check: checkSummary(project, options.adoption),
				...(place === undefined ? {} : { place, services: extracted?.services, outside: extracted?.outside }),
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
	logger.info(checkSummary(project, options.adoption));
	logger.info(`Next:\n${nextSteps.map((step) => `  ${pc.cyan(step)}`).join("\n")}`);
	logger.info(pc.dim(`create-baseplate ${version}`));
	return 0;
}

/** What the user should know after a place became a project: the scripts that aren't files. */
function placeWarnings(place: string | undefined, extracted: Extracted | undefined): string[] {
	if (place === undefined || extracted === undefined) return [];
	const mapped = extracted.services.join(", ");
	return [
		...(extracted.outside === undefined
			? [`Lune couldn't read ${place}, so the scripts outside ${mapped} aren't listed: they stay in the place.`]
			: extracted.outside.length === 0
				? []
				: [
						`These scripts stay in ${place} (Studio keeps them; the project file maps only ${mapped}): ${extracted.outside.join(", ")}. To have one in files, put its source in a file in the src/ folder of the service it should run from, and delete it in Studio.`,
					]),
		...(extracted.inModels.length === 0
			? []
			: [
					`These scripts are inside models Rojo keeps whole, as binary .rbxm files, because the models' children share names: ${extracted.inModels.join(", ")}. Give those children different names in Studio, save the place, and run \`mise exec -- rojo syncback default.project.json --input ${place}\` to have them as files.`,
				]),
	];
}

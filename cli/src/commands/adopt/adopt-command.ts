import path from "node:path";
import { Command, CommanderError } from "commander";
import spawn from "cross-spawn";
import pc from "picocolors";
import { logger, logToStderr, printJsonError } from "../../base/logger.ts";
import { progress } from "../../base/progress.ts";
import { run } from "../../base/run.ts";
import {
	type Adopted,
	type AdoptRequest,
	adoptionProblem,
	adoptKit,
	adoptTools,
	asAdopted,
	INSTALL,
	placeToAdopt,
	templatePin,
} from "../../domain/adopt/adopt.ts";
import { detectProject } from "../../domain/adopt/detect.ts";
import { type Extracted, extractPlace, type Run } from "../../domain/adopt/place.ts";
import {
	type AgentTool,
	ALL_AGENT_TOOLS,
	detectAgentTools,
	parseAgentTools,
} from "../../domain/agent-files/agent-tools.ts";
import { isMiseInstalled, noMiseMessage } from "../../domain/game/mise.ts";
import { modelOf } from "../../domain/kit/kit.ts";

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
		.option(
			"--agents <list>",
			`the coding agents to set the project up for, comma-separated: ${ALL_AGENT_TOOLS.join(", ")}, or all (default: the ones installed here, else all)`,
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
	const flags = program.opts<{
		toolsOnly: boolean;
		install: boolean;
		json: boolean;
		place?: string;
		agents?: string;
	}>();
	const agents = flags.agents === undefined ? undefined : parseAgentTools(flags.agents);
	if (typeof agents === "string") {
		if (flags.json) printJsonError(agents);
		else logger.error(agents);
		return 1;
	}
	return adopt(version, {
		agents,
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

/** The last line of a baseline run: the steps it turned off, and every step that is off now. */
interface Baseline {
	off: string[];
	turnedOff: string[];
}

function readBaseline(output: string): Baseline | undefined {
	const last = output.trim().split("\n").at(-1) ?? "";
	try {
		return JSON.parse(last) as Baseline;
	} catch {
		return undefined;
	}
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
	const detectedAgents = detectAgentTools();
	const agents: AgentTool[] = options.agents ?? (detectedAgents.length > 0 ? detectedAgents : ALL_AGENT_TOOLS);
	const spec = { name, adoption: options.adoption, agents, version };
	let adopted: Adopted;
	try {
		adopted = adoptTools(options.dir, project, spec);
	} catch (error) {
		return fail(error instanceof Error ? error.message : String(error));
	}

	let installError: string | undefined;
	let installed = false;
	let extracted: Extracted | undefined;
	let extractError: string | undefined;
	let baseline: Baseline | undefined;
	const manager = modelOf(options.dir).packageManager;
	const packagesInstall = INSTALL[manager].fresh.split(" ");
	const canInstall = options.install && isMiseInstalled();
	const spinner = progress(options.json);
	const step = async (message: string, command: string, args: string[]) => {
		if (installError !== undefined) return;
		spinner.message(message);
		const error = await run(command, args, options.dir);
		if (error !== undefined) installError = `${command} ${args.join(" ")} failed:\n${error}`;
	};
	if (canInstall) {
		spinner.start("Installing the tools with mise");
		for (const [message, args] of INSTALL_STEPS) await step(message, "mise", args);
		if (place !== undefined && installError === undefined) {
			spinner.message(`Writing ${place}'s scripts into src/`);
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
	}
	if (place === undefined || extracted !== undefined || !canInstall) adopted = adoptKit(options.dir, spec, adopted);
	if (canInstall && extractError === undefined) {
		// After the kit's files, which hold the package manager's release-age policy the lockfile is made under.
		await step("Installing the project's packages", "mise", ["exec", "--", ...packagesInstall]);
		await step("Setting up", "mise", ["run", "install"]);
		if (installError === undefined) {
			spinner.message("Running the check once, to see which steps the project's code already fails");
			const output = await runCapturing(
				"mise",
				["exec", "--", "node", ".baseplate/tooling/scripts/baseline.ts"],
				options.dir,
			);
			baseline = output.ok ? readBaseline(output.text) : undefined;
			if (!output.ok) installError = `The first check failed to run:\n${output.text}`;
		}
	}
	if (canInstall) {
		installed = installError === undefined && extractError === undefined;
		spinner.stop(installed ? "Installed the tools" : "Install failed");
	}
	if (place !== undefined && extracted === undefined && canInstall) {
		return fail(
			`Baseplate's files are in ${options.dir}, but making the Rojo project from ${place} failed, so the project has no project file yet. ${extractError ?? installError ?? ""}\nFix that, then run create-baseplate adopt again.`,
		);
	}
	if (place !== undefined && !canInstall) {
		return fail(`Making a Rojo project from ${place} needs the tools installed: run adopt without --no-install.`);
	}

	const warnings = [
		...adopted.edited.map((change) => `Changed ${change}.`),
		...adopted.clashes.map(
			(file) =>
				`${file} was already there, so Baseplate's version is beside it as ${file}.baseplate-new: merge what you want of it, then delete it.`,
		),
		...(project.language !== "typescript" || project.node?.eslintProblem === undefined
			? []
			: [project.node.eslintProblem]),
		...(project.manager?.skipped.map(
			(skipped) => `${project.manager?.file} pins ${skipped}, so mise.toml doesn't: pin it there by hand.`,
		) ?? []),
		...placeWarnings(place, extracted),
		...(installError === undefined ? [] : [installError]),
		...(baseline === undefined || baseline.off.length === 0
			? []
			: [
					`These steps of the check fail on the project's code as it is, so ${baselineVerb(baseline)} turned off in package.json's baseplate.check.off: ${baseline.off.join(", ")}. The check says so each time it passes, and \`mise run doctor\` lists them. To turn one on, run \`mise run check -- --include-off\` to see what it reports, fix that, and delete its line from the list.`,
				]),
		...(options.install && !isMiseInstalled() ? [noMiseMessage()] : []),
	];
	const nextSteps = [
		...(installed
			? []
			: [
					"mise trust && mise lock && mise install",
					`mise exec -- ${packagesInstall.join(" ")}`,
					"mise run install",
					"mise exec -- node .baseplate/tooling/scripts/baseline.ts",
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
				baseline: baseline?.off,
				...(place === undefined ? {} : { place, services: extracted?.services, outside: extracted?.outside }),
				imported: project.manager?.file,
				added: adopted.added,
				clashes: adopted.clashes,
				edited: adopted.edited,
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

const baselineVerb = (baseline: Baseline) => (baseline.off.length === 1 ? "it is" : "they are");

/** Runs a command to the end and gives its output, whether it succeeded or not. */
function runCapturing(command: string, args: string[], cwd: string): Promise<{ ok: boolean; text: string }> {
	return new Promise((resolve) => {
		const child = spawn(command, args, { cwd });
		let text = "";
		child.stdout?.on("data", (chunk: Buffer) => (text += chunk.toString()));
		child.stderr?.on("data", (chunk: Buffer) => (text += chunk.toString()));
		child.on("error", (error) => resolve({ ok: false, text: error.message }));
		child.on("close", (code) => resolve({ ok: code === 0, text }));
	});
}

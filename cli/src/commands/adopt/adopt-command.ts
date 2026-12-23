import fs from "node:fs";
import path from "node:path";
import { Command, CommanderError } from "commander";
import spawn from "cross-spawn";
import pc from "picocolors";
import type { PackageManager } from "../../../template/shared/.baseplate/tooling/lib/game.ts";
import { type Known, knownSummary } from "../../../template/shared/.baseplate/tooling/lib/rules.ts";
import { cliCommand, shellWord } from "../../base/cli-command.ts";
import { readIfThere } from "../../base/files.ts";
import { whenStopped } from "../../base/interrupt.ts";
import { logger, logToStderr, printJsonError } from "../../base/logger.ts";
import { progress } from "../../base/progress.ts";
import { capture } from "../../base/run.ts";
import {
	type Adopted,
	type Adoption,
	type AdoptRequest,
	type AdoptSpec,
	adoptAgents,
	adoptionProblem,
	adoptKit,
	adoptTools,
	asAdopted,
	INSTALL,
	placeToAdopt,
	templatePin,
} from "../../domain/adopt/adopt.ts";
import { detectProject, type ExistingProject } from "../../domain/adopt/detect.ts";
import { type Extracted, extractPlace, type Run } from "../../domain/adopt/place.ts";
import { CLASH_SUFFIX } from "../../domain/agent-files/agent-files.ts";
import {
	type AgentTool,
	ALL_AGENT_TOOLS,
	detectAgentTools,
	hookApproval,
	parseAgentTools,
} from "../../domain/agent-files/agent-tools.ts";
import { isTracked, uncommittedFiles } from "../../domain/game/git.ts";
import { isMiseInstalled, noMiseMessage, runMise } from "../../domain/game/mise.ts";
import { finishAdoption, gameNextStep, hasBaseplate, isAdoptionFinished } from "../../domain/game/scaffold.ts";
import { modelOf } from "../../domain/kit/kit.ts";

export async function runAdopt(version: string, argv: string[]): Promise<number> {
	const program = new Command("create-baseplate adopt")
		.description(
			"Add Baseplate's tools and agent setup to an existing Rojo project, leaving its code as it is, or make one from a place saved in Studio",
		)
		.argument("[dir]", "the project's folder", ".")
		.option("--tools-only", "add mise and the check, without AGENTS.md, the hooks or Studio's MCP")
		.option(
			"--place <file>",
			"the saved place (.rbxl) to make the project from, in a folder with several and no project file",
		)
		.option(
			"--agents <list>",
			`the coding agents to set the project up for, comma-separated: ${ALL_AGENT_TOOLS.join(", ")}, or all (default: the ones installed here, else all)`,
		)
		.option("--no-install", "don't install the tools (mise lock, mise install, mise run install)")
		.option("--json", "print one JSON result on stdout, for agents and scripts")
		.exitOverride();
	try {
		program.parse(argv, { from: "user" });
	} catch (error) {
		if (!(error instanceof CommanderError)) throw error;
		if (error.exitCode !== 0 && argv.includes("--json")) printJsonError(error.message);
		return error.exitCode;
	}
	const flags = program.opts<{
		toolsOnly?: boolean;
		install: boolean;
		json?: boolean;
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
		json: flags.json === true,
	});
}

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

interface Baseline {
	off: string[];
	turnedOff: string[];
	known: Known;
	failing?: { step: string; output: string }[];
	unfinished?: string[];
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
	["Installing the tools", ["install", "--quiet"]],
];

export async function adopt(version: string, options: AdoptRequest): Promise<number> {
	if (options.json) logToStderr();
	const fail = (message: string) => {
		if (options.json) printJsonError(message);
		else logger.error(message);
		return 1;
	};
	const detected = detectProject(options.dir);
	if (!fs.existsSync(options.dir)) {
		return fail(`${options.dir} doesn't exist. To start a game there, run ${cliCommand(shellWord(options.dir))}.`);
	}
	if (detected === undefined) {
		return fail(
			`${options.dir} holds no Roblox project (no *.project.json, rokit.toml, aftman.toml, foreman.toml, wally.toml, package.json with roblox-ts, or .rbxl or .rbxlx place). To start a new game instead, run ${cliCommand("my-game")}.`,
		);
	}
	if (detected.adopted === undefined && hasBaseplate(options.dir)) {
		return fail(
			`${options.dir} is a game create-baseplate made, so it has all that adopt adds. ${gameNextStep(options.dir)}.`,
		);
	}
	const problem = adoptionProblem(detected, options.place, options.dir);
	if (problem !== undefined) return fail(`${options.dir} holds a Roblox project, but: ${problem}`);
	const canInstall = options.install && isMiseInstalled();
	// The install or the first check failed, or was left out: with nothing committed yet, adopting again finishes it.
	const unfinished = canInstall && !isAdoptionFinished(options.dir);
	if (!unfinished && alreadyAdopted(options.dir, detected, options.adoption)) {
		const nextSteps = [
			"mise run install   (finishes the setup, if it isn't)",
			"mise run upgrade   (brings its files to the latest version)",
		];
		const message = `${options.dir} already has Baseplate (adopted ${detected.adopted}). Nothing was changed.`;
		if (options.json) {
			console.log(
				JSON.stringify({
					ok: true,
					dir: options.dir,
					alreadyAdopted: true,
					added: [],
					edited: [],
					clashes: [],
					warnings: [message],
					nextSteps,
				}),
			);
		} else {
			logger.info(message);
			logger.info(`Next:\n${nextSteps.map((step) => `  ${pc.cyan(step)}`).join("\n")}`);
		}
		return 0;
	}
	const place = placeToAdopt(detected, options.place);
	if (place !== undefined && !canInstall) {
		return fail(
			`Making a Rojo project from ${place} needs Rojo, which mise installs: ${options.install ? "install mise (https://mise.jdx.dev/getting-started.html)" : "run adopt without --no-install"}.`,
		);
	}
	const project = asAdopted(detected, options.place);
	const name = project.name ?? path.basename(options.dir);
	const detectedAgents = detectAgentTools();
	const agents: AgentTool[] = options.agents ?? (detectedAgents.length > 0 ? detectedAgents : ALL_AGENT_TOOLS);
	const spec = { name, adoption: options.adoption, agents, version };
	const uncommitted = uncommittedFiles(options.dir);
	const started = unfinished && detected.adopted !== undefined;
	const lockfiles = started ? ["mise.lock", ...newLockfiles(options.dir)] : [];
	whenStopped(() => fail("Stopped before Baseplate was all there. Run adopt again to finish."));
	let outcome: Outcome;
	try {
		outcome = await addBaseplate(options, project, spec, place, canInstall);
	} catch (error) {
		return fail(error instanceof Error ? error.message : String(error));
	}
	const { adopted, installError, extracted, extractError, baseline } = outcome;
	if (place !== undefined && extracted === undefined) {
		return fail(
			`Baseplate's files are in ${options.dir}, but making the Rojo project from ${place} failed, so the project has no project file yet. ${extractError ?? installError ?? ""}\nFix that, then run ${cliCommand(`adopt ${shellWord(options.dir)}`)} again.`,
		);
	}

	const installed = canInstall && installError === undefined;
	const { theirs, add } = toCommit(uncommitted, adopted, lockfiles);
	const dirty = theirs.length > 0;
	const both = theirs.filter((file) => add.includes(file));
	const warnings = [
		...addedWarnings(adopted),
		...projectWarnings(project),
		...(extracted === undefined ? [] : placeWarnings(place ?? "", extracted)),
		...(installError === undefined ? [] : [installError]),
		...(baseline === undefined ? [] : baselineWarnings(baseline)),
		...(options.install && !isMiseInstalled() ? [noMiseMessage()] : []),
		...[(options.adoption === "agents" ? hookApproval(agents) : undefined) ?? []].flat(),
		...(dirty
			? [
					`The project's git tree has changes that aren't committed: ${someOf(theirs)}. \`git add -A\` would commit them with Baseplate's files: commit your own work first, or add Baseplate's files by name (the second command under Next).${both.length === 0 ? "" : ` That command also commits what you changed in ${someOf(both)}, which Baseplate wrote or edited.`}`,
				]
			: []),
	];
	const again = [
		...(options.adoption === "tools" ? ["--tools-only"] : []),
		...(options.agents === undefined ? [] : ["--agents", options.agents.join(",")]),
	];
	const nextSteps = [
		...(installed ? [] : [cliCommand(["adopt", ...again].join(" "))]),
		"mise run check",
		...(dirty
			? [
					"git status   (commit your own changes first, then:)",
					`${addByName(add, theirs)} && git commit -m "Add Baseplate"`,
				]
			: ['git add -A && git commit -m "Add Baseplate"']),
	];
	const failing = baseline?.failing?.map(({ step }) => step) ?? [];
	const failure =
		installError ??
		(failing.length === 0
			? undefined
			: `Baseplate is added, but \`mise run check\` fails on the project's code in ${failing.join(", ")}: fix what the warnings above show, then run it again.`);
	if (options.json) {
		console.log(
			JSON.stringify({
				ok: failure === undefined,
				...(failure === undefined ? {} : { adopted: true, error: failure }),
				dir: options.dir,
				adoption: options.adoption,
				projectFile: project.projectFile,
				baseline: baseline?.off,
				known: baseline?.known,
				...(baseline?.failing === undefined ? {} : { failing: baseline.failing }),
				...(place === undefined ? {} : { place, services: extracted?.services, outside: extracted?.outside }),
				imported: project.manager?.file,
				added: adopted.added,
				clashes: adopted.clashes,
				edited: adopted.edited,
				notes: adopted.notes,
				dirtyTree: dirty,
				installed,
				warnings,
				nextSteps,
			}),
		);
		return failure === undefined ? 0 : 1;
	}
	logger.success(
		`Added Baseplate's ${options.adoption === "agents" ? "tools and agent setup" : "tools"} to ${options.dir}${project.manager === undefined ? "" : `, with ${project.manager.file}'s pins`}`,
	);
	for (const warning of warnings) if (warning !== failure) logger.warn(warning);
	if (failure !== undefined) logger.error(failure);
	logger.info(`Next:\n${nextSteps.map((step) => `  ${pc.cyan(step)}`).join("\n")}`);
	logger.info(pc.dim(`create-baseplate ${version}`));
	return failure === undefined ? 0 : 1;
}

interface Outcome {
	adopted: Adopted;
	/** What the first step that failed said; the steps after it didn't run. */
	installError?: string | undefined;
	/** Undefined for a project that had its project file, or where making one from the place failed. */
	extracted?: Extracted | undefined;
	extractError?: string | undefined;
	baseline?: Baseline | undefined;
}

/** Writes Baseplate's files and installs, in the order each needs the one before: the tools, the place's scripts, the kit, the packages, the check's baseline, AGENTS.md. */
async function addBaseplate(
	{ dir, json }: AdoptRequest,
	project: ExistingProject,
	spec: AdoptSpec,
	place: string | undefined,
	canInstall: boolean,
): Promise<Outcome> {
	const miseLock = lockChange(dir, "mise.lock", "locked the tools Baseplate added");
	const outcome: Outcome = { adopted: adoptTools(dir, project, spec) };
	const manager = project.node?.manager ?? modelOf(dir).packageManager;
	const lockfile = lockChange(dir, LOCKFILES[manager], `changed by ${manager} install`);
	const spinner = progress(json);
	const step = async (message: string, args: string[]) => {
		if (outcome.installError !== undefined) return;
		spinner.message(message);
		const error = await runMise(args, dir);
		if (error !== undefined) outcome.installError = `mise ${args.join(" ")} failed:\n${error}`;
	};
	if (canInstall) {
		spinner.start("Installing the tools with mise");
		for (const [message, args] of INSTALL_STEPS) await step(message, args);
		if (place !== undefined && outcome.installError === undefined) {
			spinner.message(`Writing ${place}'s scripts into src/`);
			try {
				outcome.extracted = extractPlace(dir, place, {
					rojo: miseTool(dir, "rojo", "rojo"),
					lune: miseTool(dir, `github:lune-org/lune@${templatePin("lune-org/lune") ?? "latest"}`, "lune"),
				});
			} catch (error) {
				outcome.extractError = error instanceof Error ? error.message : String(error);
			}
		}
	}
	// The kit is composed from the project file, which a place that couldn't be read leaves missing.
	const hasProject = place === undefined || outcome.extracted !== undefined;
	if (hasProject) outcome.adopted = adoptKit(dir, spec, outcome.adopted);
	if (canInstall && outcome.extractError === undefined) {
		// The kit's install takes the project's packages from its lockfile, which it must have first.
		if (project.language === "typescript" && lockfile.isNew) {
			await step("Locking the project's packages", ["exec", "--", ...INSTALL[manager].fresh.split(" ")]);
		}
		await step("Setting up", ["run", "install"]);
		if (outcome.installError === undefined) {
			spinner.message("Running the check once, to see which steps the project's code already fails");
			const { ok, output } = await capture(
				"mise",
				["exec", "--", "node", ".baseplate/tooling/scripts/baseline.ts"],
				dir,
			);
			if (ok) {
				outcome.baseline = readBaseline(output);
				finishAdoption(dir);
			} else outcome.installError = `The first check failed to run:\n${output}`;
		}
	}
	if (hasProject) outcome.adopted = adoptAgents(dir, spec, outcome.adopted);
	miseLock.record(outcome.adopted);
	lockfile.record(outcome.adopted);
	const installed = outcome.installError === undefined && outcome.extractError === undefined;
	if (canInstall) spinner.stop(installed ? "Installed the tools" : "Install failed");
	return outcome;
}

const LOCKFILES: Record<PackageManager, string> = {
	pnpm: "pnpm-lock.yaml",
	npm: "package-lock.json",
	yarn: "yarn.lock",
	bun: "bun.lock",
};

/** Looks at a lockfile now, to record later what the install did to it. */
function lockChange(dir: string, file: string, change: string) {
	const before = readIfThere(path.join(dir, file));
	return {
		isNew: before === undefined,
		record(adopted: Adopted) {
			if (readIfThere(path.join(dir, file)) === before) return;
			if (before === undefined) adopted.added = [...new Set([...adopted.added, file])].sort();
			else if (!adopted.edited.some((edit) => edit.startsWith(`${file}:`))) adopted.edited.push(`${file}: ${change}`);
		},
	};
}

const addedWarnings = ({ edited, clashes, notes }: Adopted) => [
	...edited.map((change) => `Changed ${change}.`),
	...clashes.map((file) =>
		file === "AGENTS.md" || file === "CLAUDE.md"
			? `${file} was already there, so yours stays and Baseplate's is beside it as ${file}.baseplate-new. Baseplate's tells an agent how to work here: the check, the tasks, the skills. To use it, merge what you want of it into ${file} (or ask your agent to), then delete ${file}.baseplate-new. The hooks, guard and skills work without it.`
			: `${file} was already there, so Baseplate's version is beside it as ${file}.baseplate-new: merge what you want of it, then delete it.`,
	),
	...notes,
];

const projectWarnings = ({ language, node, manager }: ExistingProject) => [
	...(language !== "typescript" || node?.eslintProblem === undefined ? [] : [node.eslintProblem]),
	...(manager?.skipped.map(
		(skipped) => `${manager.file} pins ${skipped}, so mise.toml doesn't: pin it there by hand.`,
	) ?? []),
];

const baselineWarnings = ({ known, off, failing = [], unfinished = [] }: Baseline) => [
	...(Object.keys(known).length === 0
		? []
		: [
				`The project's code already has problems, which are recorded by file in .baseplate/project.json's check.known and let through: ${knownSummary(known)}. These steps stay on, so a new problem fails the check. \`mise run check --include-off\` shows the recorded ones; as you fix them, lower or delete their counts.`,
			]),
	...(off.length === 0
		? []
		: [
				`These steps of the check fail on the project's code as it is, in a way that can't be counted by file, so ${off.length === 1 ? "it is" : "they are"} turned off in .baseplate/project.json's check.off: ${off.join(", ")}. Nothing they cover is checked. The check says so each time it passes, and \`mise run doctor\` lists them. To turn one on, run \`mise run check --include-off\` to see what it reports, fix that, and delete its line from the list.`,
			]),
	...(unfinished.length === 0
		? []
		: [
				`The first check ran out of time in ${unfinished.join(", ")}, which says nothing about the project's code: run \`mise run check\` again to see whether it passes.`,
			]),
	...failing.map(({ step, output }) =>
		step in known
			? `The ${step} step fails with more than check.known records for it, so \`mise run check\` fails until that is fixed. What it reports:\n${output}`
			: `The ${step} step fails on the project's code, and it can't be turned off: the steps after it (the place, the tests, the type-check) work on what it makes, so \`mise run check\` fails until it passes. What it reports:\n${output}`,
	),
];

/** The lockfiles the packages have and git doesn't: the install made them. */
const newLockfiles = (dir: string) => Object.values(LOCKFILES).filter((file) => !isTracked(dir, file));

/** Which uncommitted files are the project's own, wholly or in part, and which files hold what Baseplate did. */
function toCommit(uncommitted: string[], adopted: Adopted, lockfiles: string[]) {
	const ours = new Set([...adopted.kept, ...lockfiles]);
	const isOurs = (file: string) => file.startsWith(".baseplate/") || ours.has(file);
	const add = [
		...adopted.added,
		...adopted.edited.map((change) => change.split(":")[0] ?? ""),
		...adopted.clashes.map((file) => `${file}${CLASH_SUFFIX}`),
		...uncommitted.filter((file) => isOurs(file) || adopted.mixed.includes(file)),
	];
	return { theirs: uncommitted.filter((file) => !isOurs(file)), add: [...new Set(add)] };
}

const someOf = (files: string[]) =>
	files.length > 5 ? `${files.slice(0, 5).join(", ")} and ${files.length - 5} more` : files.join(", ");

/** Adds Baseplate's files alone, each by the top folder that holds nothing uncommitted of the project's. */
function addByName(add: string[], theirs: string[]): string {
	const named = add.map((file) => {
		const parts = file.split("/");
		const folders = parts.map((_, depth) => parts.slice(0, depth + 1).join("/"));
		return folders.find((folder) => !theirs.some((one) => one === folder || one.startsWith(`${folder}/`))) ?? file;
	});
	const words = [...new Set(named)].sort();
	return `git add ${words.map((entry) => (/^[\w./-]+$/.test(entry) ? entry : JSON.stringify(entry))).join(" ")}`;
}

function alreadyAdopted(dir: string, project: ExistingProject, wanted: Adoption) {
	if (project.adopted === undefined || project.projectFile === undefined) return false;
	if (project.adopted === "tools" && wanted === "agents") return false;
	const has = fs.existsSync(path.join(dir, ".baseplate", "tooling", "tasks.toml"));
	return has && (project.adopted === "tools" || fs.existsSync(path.join(dir, ".baseplate", "agent-files.json")));
}

function placeWarnings(place: string, extracted: Extracted): string[] {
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

import fs from "node:fs";
import path from "node:path";
import * as p from "@clack/prompts";
import { Command, CommanderError, Option } from "commander";
import pc from "picocolors";
import { cliCommand, shellWord } from "../../base/cli-command.ts";
import { printJsonError } from "../../base/logger.ts";
import { platformProblem } from "../../base/platform.ts";
import { DEFAULT_LANGUAGE, type Language, languages } from "../../domain/add-ons/language.ts";
import { type AddOnChoices, addOns, flagHelp, settleChoices } from "../../domain/add-ons/questions.ts";
import { ADOPTION_CHOICES, type AdoptRequest, adoptionProblem } from "../../domain/adopt/adopt.ts";
import { detectProject } from "../../domain/adopt/detect.ts";
import {
	AGENT_TOOLS,
	type AgentTool,
	ALL_AGENT_TOOLS,
	detectAgentTools,
	parseAgentTools,
} from "../../domain/agent-files/agent-tools.ts";
import { nameProblem } from "../../domain/game/app-name.ts";
import {
	folderBlocker,
	folderProblem,
	gameNextStep,
	hasBaseplate,
	otherFiles,
	replacedFiles,
} from "../../domain/game/scaffold.ts";
import { DEFAULT_START, emptyProblem, type Start, starts } from "../../domain/game/start.ts";
import { expandHome, parseNameAndPath, withSluggedName } from "./parse-name-and-path.ts";
import { playTitle } from "./title.ts";

const DEFAULT_APP_NAME = "my-game";

export interface CliResults {
	name: string;
	dir: string;
	git: boolean;
	install: boolean;
	json: boolean;
	language: Language;
	start: Start;
	addOns: AddOnChoices;
	agents: AgentTool[];
	ask: boolean;
}

interface Flags {
	yes?: boolean;
	git: boolean;
	install: boolean;
	json?: boolean;
	name?: string;
	language?: Language;
	start?: Start;
	agents?: string;
}

/** What the command line says, checked. */
interface Given {
	flags: Flags;
	/** The folder as it was typed, and with its last part made a name. */
	typed: string | undefined;
	folder: string | undefined;
	addOns: Partial<AddOnChoices>;
	choices: AddOnChoices;
	agents: AgentTool[] | undefined;
	ask: boolean;
	refuse: (problem: string) => never;
}

/**
 * The flags `npm create` kept for itself. Before a `--`, npm reads every flag as its own option and
 * passes it on only as an npm_config_* variable, with a value flag's value turned into a second
 * folder argument (`--ui vide` arrives as `ui=true` and `vide`), so they can't be recovered. npm's
 * own `--yes` isn't listed: npm uses it too.
 */
function flagsNpmTook(): string[] {
	if (process.env.npm_command !== "init") return [];
	const names = ["json", "git", "install", "language", "start", "agents", ...addOns.map((addOn) => addOn.name)];
	return names
		.filter((name) => process.env[`npm_config_${name}`] !== undefined)
		.map((name) => (name === "git" || name === "install" ? `--no-${name}` : `--${name}`));
}

/** The flags that shape a new game, which an existing project's own files settle. */
function unusedWhenAdopting(flags: Flags, givenAddOns: Partial<AddOnChoices>): string[] {
	return [
		...(flags.name === undefined ? [] : ["--name"]),
		...(flags.language === undefined ? [] : ["--language"]),
		...(flags.start === undefined ? [] : ["--start"]),
		...Object.keys(givenAddOns).map((name) => `--${name}`),
		...(flags.git ? [] : ["--no-git"]),
	];
}

/** The agents given with --agents, else the ones installed here, or all: asked for, or taken as they are. */
async function agentsFor({ agents, ask }: Given): Promise<AgentTool[]> {
	if (agents !== undefined) return agents;
	const detected = detectAgentTools();
	const initial = detected.length > 0 ? detected : ALL_AGENT_TOOLS;
	if (!ask) return initial;
	return answerTo(
		p.multiselect<AgentTool>({
			message: `Which coding agents will you use? ${detected.length > 0 ? "The ones installed here are picked" : "None found installed here, so all are picked"}; AGENTS.md and the skills serve every agent.`,
			options: AGENT_TOOLS.map(({ value, label }) => ({ value, label })),
			initialValues: initial,
			required: false,
		}),
	);
}

function answerProblem(input: string, name: string | undefined): string | undefined {
	const parsed = parseNameAndPath(input);
	return nameProblem(name ?? parsed.name) ?? folderBlocker(parsed.dir);
}

/** The answer, or the end of the CLI for a Ctrl-C, with the exit code a shell gives a command it interrupts. */
async function answerTo<T>(question: Promise<T>): Promise<Exclude<T, symbol>> {
	const answer = await question;
	if (!p.isCancel(answer)) return answer as Exclude<T, symbol>;
	p.cancel("Cancelled.");
	process.exit(130);
}

const NEW_GAME = "npm create baseplate my-game";

function commandInside(typedFolder: string | undefined, inside: string): string {
	const args = process.argv.slice(2);
	const at = typedFolder === undefined ? -1 : args.indexOf(typedFolder);
	if (at === -1) args.unshift(inside);
	else args[at] = inside;
	return cliCommand(args.map((arg) => shellWord(arg)).join(" "));
}

/** What to create, or the project to add Baseplate to instead; it ends the CLI for anything else. */
export async function runCli(version: string, otherCommands: string): Promise<CliResults | AdoptRequest> {
	const given = readArguments(version, otherCommands);
	const adoption = await adoptInstead(given);
	if (adoption !== undefined) return adoption;
	const unsupported = platformProblem();
	if (unsupported !== undefined) given.refuse(unsupported);
	return given.ask ? askForGame(given) : gameAsGiven(given);
}

/** A folder that is there already is the one meant; a new one is made with the game's name. */
const named = (typed: string, flags: Flags) =>
	flags.name !== undefined || fs.existsSync(path.resolve(typed)) ? typed : withSluggedName(typed);

function readArguments(version: string, otherCommands: string): Given {
	const program = new Command("create-baseplate")
		.description("Create a Roblox game, in roblox-ts or Luau, set up for coding agents")
		.argument("[dir]", `the folder to create, which also names the game (default: ${DEFAULT_APP_NAME})`)
		.option("-y, --yes", "take the defaults for everything not given, without asking")
		.option("--no-git", "don't make the project a git repo")
		.option("--no-install", "don't install the tools and packages (mise install, mise run install)")
		.option("--json", "print one JSON result on stdout, for agents and scripts; implies --yes")
		.option("--name <name>", "the game's name, when the folder's name can't be it (default: the folder's name)")
		.option(
			"--agents <list>",
			`the coding agents to set the game up for, comma-separated: ${ALL_AGENT_TOOLS.join(", ")}, or all (default: the ones installed here, else all)`,
		)
		.addHelpText("after", `\n${otherCommands}`);
	program.addOption(
		new Option("--language <language>", `the game's language (default: ${DEFAULT_LANGUAGE})`).choices(
			languages.map((language) => language.value),
		),
	);
	program.addOption(
		new Option(
			"--start <kind>",
			`what to start from: a starter game, with its libraries, an example and tests, or an empty project, with only the agent kit (default: ${DEFAULT_START})`,
		).choices(starts.map((start) => start.value)),
	);
	for (const addOn of addOns) {
		program.addOption(new Option(`--${addOn.name} <${addOn.valueName}>`, flagHelp(addOn)));
	}
	program.version(version).exitOverride();
	const taken = flagsNpmTook();
	if (taken.length > 0) {
		const message = `npm read ${taken.join(", ")} as its own option${taken.length > 1 ? "s" : ""}, so create-baseplate never got ${taken.length > 1 ? "them" : "it"}. Give them with npx instead: npx create-baseplate my-game --yes`;
		if (process.env.npm_config_json === "true") printJsonError(message);
		else console.error(message);
		process.exit(2);
	}
	try {
		program.parse();
	} catch (error) {
		if (!(error instanceof CommanderError)) throw error;
		// Commander has printed the message.
		if (error.exitCode !== 0 && process.argv.includes("--json")) {
			printJsonError(error.message);
		}
		process.exit(error.exitCode);
	}

	const flags = program.opts<Flags>();
	const opts = program.opts<Record<string, unknown>>();
	const givenAddOns: Partial<AddOnChoices> = Object.fromEntries(
		addOns
			.map((addOn) => [addOn.name, opts[addOn.name]] as const)
			.filter((entry): entry is readonly [string, string] => typeof entry[1] === "string"),
	);
	const typed = program.args[0];
	const ask = !flags.yes && !flags.json && process.stdin.isTTY && process.stdout.isTTY;
	const refuse = (problem: string): never => {
		if (flags.json) printJsonError(problem);
		else if (ask) p.cancel(problem);
		else console.error(problem);
		process.exit(1);
	};
	const startProblem = flags.start === "empty" ? emptyProblem(givenAddOns) : undefined;
	if (startProblem !== undefined) refuse(startProblem);
	const settled = settleChoices(givenAddOns);
	if ("problem" in settled) return refuse(settled.problem);
	const agents = flags.agents === undefined ? undefined : parseAgentTools(flags.agents);
	if (typeof agents === "string") return refuse(agents);
	return {
		flags,
		typed,
		folder: typed === undefined ? undefined : named(typed, flags),
		addOns: givenAddOns,
		choices: settled.choices,
		agents,
		ask,
		refuse,
	};
}

/** A Roblox project, named or the folder this runs in, takes Baseplate as it is, without a new game's questions. */
async function adoptInstead(given: Given): Promise<AdoptRequest | undefined> {
	const { flags, folder, ask, refuse } = given;
	const dir = folder === undefined ? process.cwd() : parseNameAndPath(folder).dir;
	const where = folder === undefined ? "This folder" : dir;
	const existing = detectProject(dir);
	if (hasBaseplate(dir)) {
		refuse(
			`${where} is a Baseplate game already. ${gameNextStep(dir)}; to create a new game, name a new folder, as in ${NEW_GAME}.`,
		);
	}
	if (existing === undefined) return undefined;
	const problem = adoptionProblem(existing, undefined, dir);
	if (!ask || problem !== undefined) {
		if (folder !== undefined) return undefined;
		return refuse(
			problem === undefined
				? `This folder holds a Roblox project. To add Baseplate to it, run ${cliCommand("adopt")} (--tools-only for the tools without the agent setup); to create a new game, name its folder, as in ${NEW_GAME}.`
				: `This folder holds a Roblox project, but Baseplate can't be added to it yet. ${problem} To create a new game instead, name its folder, as in ${NEW_GAME}.`,
		);
	}
	p.intro(pc.inverse(" create-baseplate "));
	const toolsOnly = existing.adopted === "tools";
	const adoption = await answerTo(
		p.select({
			message: toolsOnly
				? `${where} has Baseplate's tools. What should Baseplate do?`
				: `${where} already holds a Roblox project. What should Baseplate do?`,
			options: ADOPTION_CHOICES.filter((choice) => !toolsOnly || choice.value !== "tools").map((choice) => ({
				...choice,
			})),
		}),
	);
	if (adoption === "new") {
		p.cancel(`Run it again with a new folder for the game, as in ${NEW_GAME}.`);
		process.exit(0);
	}
	const unused = unusedWhenAdopting(flags, given.addOns);
	if (unused.length > 0) {
		p.log.warn(`Ignoring ${unused.join(", ")}: only a new game takes ${unused.length > 1 ? "them" : "it"}.`);
	}
	const agents = await agentsFor(adoption === "agents" ? given : { ...given, ask: false });
	return { dir, adoption, agents, install: flags.install, json: false };
}

async function gameAsGiven(given: Given): Promise<CliResults> {
	const { flags, folder = DEFAULT_APP_NAME, refuse } = given;
	const { dir, name: folderName } = parseNameAndPath(folder);
	const name = flags.name ?? folderName;
	const problem = nameProblem(name);
	if (problem !== undefined) refuse(problem);
	const full = folderProblem(dir);
	if (full !== undefined) {
		const retry = folderProblem(path.join(dir, name)) === undefined && otherFiles(dir).length > 0;
		refuse(
			retry
				? `${full}\nTo create the game in a new folder inside it, run: ${commandInside(given.typed, path.join(folder, name))}`
				: full,
		);
	}
	const start = flags.start ?? DEFAULT_START;
	return {
		name,
		dir,
		git: flags.git,
		install: flags.install,
		json: flags.json === true,
		language: flags.language ?? DEFAULT_LANGUAGE,
		start,
		addOns: start === "empty" ? {} : given.choices,
		agents: await agentsFor(given),
		ask: false,
	};
}

async function askForGame(given: Given): Promise<CliResults> {
	const { flags, folder } = given;
	const problem = folder === undefined ? undefined : answerProblem(folder, flags.name);
	if (problem !== undefined) given.refuse(problem);
	await playTitle();
	p.intro(pc.inverse(" create-baseplate "));
	const { name, dir } = parseNameAndPath(await askFolder(given));
	if (dir === process.cwd()) p.log.info(`Creating ${name} in this folder`);
	const language =
		flags.language ??
		(await answerTo(
			p.select<Language>({
				message: "Will you be using Luau or TypeScript?",
				initialValue: DEFAULT_LANGUAGE,
				options: languages.map(({ value, label }) => ({ value, label })),
			}),
		));
	let start = flags.start ?? DEFAULT_START;
	if (flags.start === undefined && emptyProblem(given.addOns) === undefined) {
		start = await answerTo(
			p.select<Start>({
				message: "Start from a starter game, or an empty project?",
				initialValue: DEFAULT_START,
				options: starts.map(({ value, label }) => ({ value, label })),
			}),
		);
	}
	const chosen: AddOnChoices = start === "empty" ? {} : given.choices;
	for (const { name, question, choices, defaultValue } of start === "empty" ? [] : addOns) {
		if (question === undefined || given.addOns[name] !== undefined) continue;
		chosen[name] = await answerTo(
			p.select<string>({
				message: question,
				initialValue: defaultValue,
				options: choices.map(({ value, label }) => ({ value, label })),
			}),
		);
	}
	const agents = await agentsFor(given);
	const git =
		flags.git &&
		(await answerTo(p.confirm({ message: "Should we initialize a Git repository and make the first commit?" })));
	return {
		name: flags.name ?? name,
		dir,
		git,
		install: flags.install,
		json: false,
		language,
		start,
		addOns: chosen,
		agents,
		ask: true,
	};
}

/** The folder for the game, asked for until it is one a game can start in. */
async function askFolder({ flags, folder }: Given): Promise<string> {
	let target = folder;
	let typedName = false;
	const here = flags.name ?? parseNameAndPath(".").name;
	if (
		target === undefined &&
		nameProblem(here) === undefined &&
		folderBlocker(process.cwd()) === undefined &&
		otherFiles(process.cwd()).length === 0
	) {
		const replaced = replacedFiles(process.cwd());
		const inHere = await answerTo(
			p.confirm({
				message: `Create your game in this folder (${here})?${replaced.length === 0 ? "" : ` Its ${replaced.join(" and ")} become${replaced.length > 1 ? "" : "s"} the game's; git keeps the old.`}`,
			}),
		);
		if (inHere) return ".";
	}
	for (;;) {
		if (target === undefined) {
			const answer = await answerTo(
				p.text({
					message: "What's your game called?",
					placeholder: DEFAULT_APP_NAME,
					defaultValue: DEFAULT_APP_NAME,
					validate: (value) => answerProblem(named(expandHome(value || DEFAULT_APP_NAME), flags), flags.name),
				}),
			);
			const typed = expandHome(answer || DEFAULT_APP_NAME);
			target = named(typed, flags);
			typedName = !/[\\/]/.test(typed) && !typed.startsWith(".");
			if (target !== typed) p.log.info(`Creating it as ${parseNameAndPath(target).name}`);
		}
		const { name, dir } = parseNameAndPath(target);
		if (otherFiles(dir).length === 0) return target;
		const slug = flags.name ?? name;
		const shown = path.relative(process.cwd(), dir);
		const where = shown === "" ? undefined : shown.startsWith("..") || path.isAbsolute(shown) ? dir : shown;
		const inside = where === undefined ? slug : path.join(where, slug);
		const answer = await answerTo(
			p.select({
				message: where === undefined ? "This folder already has files in it." : `${where} already has files in it.`,
				initialValue: typedName ? "again" : "inside",
				options: [
					{ value: "inside", label: `Create the game in a new folder inside it (${inside})` },
					{ value: "again", label: "Choose another name" },
				],
			}),
		);
		const problem = answer === "inside" ? folderProblem(path.join(dir, slug)) : undefined;
		if (answer === "inside" && problem === undefined) return path.join(target, slug);
		if (problem !== undefined) p.log.error(problem);
		target = undefined;
	}
}

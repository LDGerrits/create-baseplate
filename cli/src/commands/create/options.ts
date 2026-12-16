import fs from "node:fs";
import path from "node:path";
import * as p from "@clack/prompts";
import { Command, CommanderError, Option } from "commander";
import pc from "picocolors";
import { cliCommand, shellWord } from "../../base/cli-command.ts";
import { printJsonError } from "../../base/logger.ts";
import { platformProblem } from "../../base/platform.ts";
import { DEFAULT_LANGUAGE, type Language, languages } from "../../domain/add-ons/language.ts";
import { type AddOnChoices, addOns, flagHelp, flagProblem, settleChoices } from "../../domain/add-ons/questions.ts";
import { ADOPTION_CHOICES, type Adoption, type AdoptRequest, adoptionProblem } from "../../domain/adopt/adopt.ts";
import { detectProject } from "../../domain/adopt/detect.ts";
import {
	AGENT_TOOLS,
	type AgentTool,
	ALL_AGENT_TOOLS,
	detectAgentTools,
	parseAgentTools,
} from "../../domain/agent-files/agent-tools.ts";
import { nameProblem } from "../../domain/game/app-name.ts";
import { folderBlocker, folderProblem, hasBaseplate, otherFiles, replacedFiles } from "../../domain/game/scaffold.ts";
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
function unusedWhenAdopting(
	flags: { git: boolean; name?: string; language?: string; start?: string },
	givenAddOns: Partial<AddOnChoices>,
): string[] {
	return [
		...(flags.name === undefined ? [] : ["--name"]),
		...(flags.language === undefined ? [] : ["--language"]),
		...(flags.start === undefined ? [] : ["--start"]),
		...Object.keys(givenAddOns).map((name) => `--${name}`),
		...(flags.git ? [] : ["--no-git"]),
	];
}

function askAgents(detected: AgentTool[], initial: AgentTool[]) {
	return p.multiselect({
		message: `Which coding agents will you use? ${detected.length > 0 ? "The ones installed here are picked" : "None found installed here, so all are picked"}; AGENTS.md and the skills serve every agent.`,
		options: AGENT_TOOLS.map(({ value, label }) => ({ value, label })),
		initialValues: initial,
		required: false,
	});
}

function answerProblem(input: string, name: string | undefined): string | undefined {
	const parsed = parseNameAndPath(input);
	return nameProblem(name ?? parsed.name) ?? folderBlocker(parsed.dir);
}

/** Ctrl-C at a question: the exit code a shell gives a command it interrupts. */
const CANCELLED = 130;

const NEW_GAME = "npm create baseplate my-game";

function commandInside(typedFolder: string | undefined, inside: string): string {
	const args = process.argv.slice(2);
	const at = typedFolder === undefined ? -1 : args.indexOf(typedFolder);
	if (at === -1) args.unshift(inside);
	else args[at] = inside;
	return cliCommand(args.map((arg) => shellWord(arg)).join(" "));
}

export async function runCli(version: string): Promise<CliResults | AdoptRequest | undefined> {
	const program = new Command("create-baseplate")
		.description("Create a Roblox game, in roblox-ts or Luau, set up for coding agents")
		.argument("[dir]", `the folder to create, which also names the game (default: ${DEFAULT_APP_NAME})`)
		.option("-y, --yes", "take the defaults for everything not given, without asking", false)
		.option("--no-git", "don't make the project a git repo")
		.option("--no-install", "don't install the tools and packages (mise install, mise run install)")
		.option("--json", "print one JSON result on stdout, for agents and scripts; implies --yes", false)
		.option("--name <name>", "the game's name, when the folder's name can't be it (default: the folder's name)")
		.option(
			"--agents <list>",
			`the coding agents to set the game up for, comma-separated: ${ALL_AGENT_TOOLS.join(", ")}, or all (default: the ones installed here, else all)`,
		)
		.addHelpText(
			"after",
			`
Other commands:
  setup         in a game whose tools aren't installed, install them and make the first commit
  adopt [dir]   add Baseplate to a Roblox project you already have (adopt --help)
  sync          in a game, bring its agent files up to this version (sync --help)
  upgrade       in a game, move it to this version, then install and check; mise run upgrade there runs the latest
  doc [topic]   print a page of the docs, offline; without a topic, list them
  doctor        check this machine, and a game, and say how to fix what's wrong (doctor --help)
  help          print this

To create a game in a folder named like a command, write ./setup, ./adopt, ./sync, ./upgrade, ./doc, ./doctor or ./help.`,
		);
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

	const flags = program.opts<{
		yes: boolean;
		git: boolean;
		install: boolean;
		json: boolean;
		name?: string;
		language?: Language;
		start?: Start;
		agents?: string;
	}>();
	const opts = program.opts<Record<string, unknown>>();
	const givenAddOns: Partial<AddOnChoices> = Object.fromEntries(
		addOns
			.map((addOn) => [addOn.name, opts[addOn.name]] as const)
			.filter((entry): entry is readonly [string, string] => typeof entry[1] === "string"),
	);
	// A folder that is there already is the one meant; a new one is made with the game's name.
	const named = (typed: string) =>
		flags.name !== undefined || fs.existsSync(path.resolve(typed)) ? typed : withSluggedName(typed);
	const given = program.args[0] === undefined ? undefined : named(program.args[0]);
	const ask = !flags.yes && !flags.json && process.stdin.isTTY && process.stdout.isTTY;
	const refuse = (problem: string): never => {
		if (flags.json) printJsonError(problem);
		else if (ask) p.cancel(problem);
		else console.error(problem);
		process.exit(1);
	};

	if (flags.start === "empty") {
		const problem = emptyProblem(givenAddOns);
		if (problem !== undefined) refuse(problem);
	}
	let language = flags.language ?? DEFAULT_LANGUAGE;
	let start: Start = flags.start ?? DEFAULT_START;
	let input = given ?? DEFAULT_APP_NAME;
	let hereName: string | undefined;
	const { install } = flags;
	const settle = () => {
		const settled = settleChoices(givenAddOns);
		return "problem" in settled ? refuse(settled.problem) : settled.choices;
	};
	const languageGiven = flags.language !== undefined;
	if (ask) {
		const problem = flagProblem(givenAddOns);
		if (problem !== undefined) refuse(problem);
	}
	const givenAgents = flags.agents === undefined ? undefined : parseAgentTools(flags.agents);
	if (typeof givenAgents === "string") refuse(givenAgents);
	const detected = detectAgentTools();
	let agents: AgentTool[] =
		(givenAgents as AgentTool[] | undefined) ?? (detected.length > 0 ? detected : ALL_AGENT_TOOLS);

	// A Roblox project, named or the folder this runs in, takes Baseplate as it is, without a new game's questions.
	const projectDir = given === undefined ? process.cwd() : parseNameAndPath(given).dir;
	const existing = detectProject(projectDir);
	const where = given === undefined ? "This folder" : projectDir;
	if (hasBaseplate(projectDir)) {
		refuse(
			`${where} is a Baseplate game already. To bring it to the latest version, run \`mise run upgrade\` in it; to create a new game, name a new folder, as in ${NEW_GAME}.`,
		);
	}
	const adoptable = existing !== undefined && adoptionProblem(existing, undefined, projectDir) === undefined;
	if (given === undefined && existing !== undefined && !(ask && adoptable)) {
		const problem = adoptionProblem(existing, undefined, projectDir);
		refuse(
			problem === undefined
				? `This folder holds a Roblox project. To add Baseplate to it, run ${cliCommand("adopt")} (--tools-only for the tools without the agent setup); to create a new game, name its folder, as in ${NEW_GAME}.`
				: `This folder holds a Roblox project, but Baseplate can't be added to it yet. ${problem} To create a new game instead, name its folder, as in ${NEW_GAME}.`,
		);
	}
	if (ask && adoptable && existing !== undefined) {
		p.intro(pc.inverse(" create-baseplate "));
		const toolsOnly = existing.adopted === "tools";
		const answer = await p.select({
			message: toolsOnly
				? `${where} has Baseplate's tools. What should Baseplate do?`
				: `${where} already holds a Roblox project. What should Baseplate do?`,
			options: ADOPTION_CHOICES.filter((choice) => !toolsOnly || choice.value !== "tools").map((choice) => ({
				...choice,
			})),
		});
		if (p.isCancel(answer)) {
			p.cancel("Cancelled.");
			process.exit(CANCELLED);
		}
		if (answer === "new") {
			p.cancel(`Run it again with a new folder for the game, as in ${NEW_GAME}.`);
			process.exit(0);
		}
		const unused = unusedWhenAdopting(flags, givenAddOns);
		if (unused.length > 0) {
			p.log.warn(`Ignoring ${unused.join(", ")}: only a new game takes ${unused.length > 1 ? "them" : "it"}.`);
		}
		if (answer === "agents" && givenAgents === undefined) {
			const picked = await askAgents(detected, agents);
			if (p.isCancel(picked)) {
				p.cancel("Cancelled.");
				process.exit(CANCELLED);
			}
			agents = picked as AgentTool[];
		}
		return { dir: projectDir, adoption: answer as Adoption, agents, install: flags.install, json: false };
	}
	const unsupported = platformProblem();
	if (unsupported !== undefined) refuse(unsupported);
	if (ask && given !== undefined) {
		const problem = answerProblem(given, flags.name);
		if (problem !== undefined) refuse(problem);
	}
	let chosen: AddOnChoices;
	let git = flags.git;
	if (ask) {
		await playTitle();
		p.intro(pc.inverse(" create-baseplate "));
		const cancelled = (value: unknown) => {
			if (!p.isCancel(value)) return;
			p.cancel("Cancelled.");
			process.exit(CANCELLED);
		};
		let target = given;
		let typedName = false;
		const hereSlug = parseNameAndPath(".").name;
		if (
			target === undefined &&
			nameProblem(flags.name ?? hereSlug) === undefined &&
			folderBlocker(process.cwd()) === undefined &&
			otherFiles(process.cwd()).length === 0
		) {
			const replaced = replacedFiles(process.cwd());
			const answer = await p.confirm({
				message: `Create your game in this folder (${flags.name ?? hereSlug})?${replaced.length === 0 ? "" : ` Its ${replaced.join(" and ")} become${replaced.length > 1 ? "" : "s"} the game's; git keeps the old.`}`,
			});
			cancelled(answer);
			if (answer === true) {
				target = ".";
				hereName = hereSlug;
			}
		}
		for (;;) {
			if (target === undefined) {
				const answer = await p.text({
					message: "What's your game called?",
					placeholder: DEFAULT_APP_NAME,
					defaultValue: DEFAULT_APP_NAME,
					validate: (value) => answerProblem(named(expandHome(value || DEFAULT_APP_NAME)), flags.name),
				});
				cancelled(answer);
				const typed = expandHome((answer as string) || DEFAULT_APP_NAME);
				target = named(typed);
				typedName = !/[\\/]/.test(typed) && !typed.startsWith(".");
				if (target !== typed) p.log.info(`Creating it as ${parseNameAndPath(target).name}`);
			}
			const { name, dir: folder } = parseNameAndPath(target);
			const files = otherFiles(folder);
			if (files.length === 0) break;
			const slug = flags.name ?? name;
			const shown = path.relative(process.cwd(), folder);
			const where = shown === "" ? undefined : shown.startsWith("..") || path.isAbsolute(shown) ? folder : shown;
			const inside = where === undefined ? slug : path.join(where, slug);
			const answer = await p.select({
				message: where === undefined ? "This folder already has files in it." : `${where} already has files in it.`,
				initialValue: typedName ? "again" : "inside",
				options: [
					{ value: "inside", label: `Create the game in a new folder inside it (${inside})` },
					{ value: "again", label: "Choose another name" },
				],
			});
			cancelled(answer);
			if (answer === "again") {
				target = undefined;
				continue;
			}
			const problem = folderProblem(path.join(folder, slug));
			if (problem !== undefined) {
				p.log.error(problem);
				target = undefined;
				continue;
			}
			target = path.join(target, slug);
			break;
		}
		const { name, dir: folder } = parseNameAndPath(target);
		if (folder === process.cwd()) p.log.info(`Creating ${hereName ?? name} in this folder`);
		if (!languageGiven) {
			const answer = await p.select({
				message: "Will you be using Luau or TypeScript?",
				initialValue: DEFAULT_LANGUAGE as Language,
				options: languages.map(({ value, label }) => ({ value, label })),
			});
			cancelled(answer);
			language = answer as Language;
		}
		const settled = settle();
		if (flags.start === undefined && emptyProblem(givenAddOns) === undefined) {
			const answer = await p.select({
				message: "Start from a starter game, or an empty project?",
				initialValue: DEFAULT_START as Start,
				options: starts.map(({ value, label }) => ({ value, label })),
			});
			cancelled(answer);
			start = answer as Start;
			if (start === "empty") {
				const problem = emptyProblem(givenAddOns);
				if (problem !== undefined) refuse(problem);
			}
		}
		const picked: AddOnChoices = start === "empty" ? {} : settled;
		const asked = start === "empty" ? [] : addOns.filter((addOn) => givenAddOns[addOn.name] === undefined);
		for (const { name, question, choices, defaultValue } of asked) {
			if (question === undefined) continue;
			const answer = await p.select({
				message: question,
				initialValue: defaultValue,
				options: choices.map(({ value, label }) => ({ value, label })),
			});
			cancelled(answer);
			picked[name] = answer as string;
		}
		if (givenAgents === undefined) {
			const answer = await askAgents(detected, agents);
			cancelled(answer);
			agents = answer as AgentTool[];
		}
		if (git) {
			const answer = await p.confirm({ message: "Should we initialize a Git repository and make the first commit?" });
			cancelled(answer);
			git = answer === true;
		}
		chosen = picked;
		input = target;
	} else {
		const problem = nameProblem(flags.name ?? parseNameAndPath(input).name);
		if (problem !== undefined) refuse(problem);
		const { dir: folder, name } = parseNameAndPath(input);
		const full = folderProblem(folder);
		if (full !== undefined) {
			const inside = path.join(input, flags.name ?? name);
			const retry = folderProblem(path.join(folder, flags.name ?? name)) === undefined && otherFiles(folder).length > 0;
			refuse(
				retry
					? `${full}\nTo create the game in a new folder inside it, run: ${commandInside(program.args[0], inside)}`
					: full,
			);
		}
		chosen = start === "empty" ? {} : settle();
	}

	const { name, dir } = parseNameAndPath(input);
	return {
		name: flags.name ?? hereName ?? name,
		dir,
		git,
		install,
		json: flags.json,
		language,
		start,
		addOns: chosen,
		agents,
		ask,
	};
}

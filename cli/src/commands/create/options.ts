import path from "node:path";
import * as p from "@clack/prompts";
import { Command, CommanderError, Option } from "commander";
import pc from "picocolors";
import { printJsonError } from "../../base/logger.ts";
import { platformProblem } from "../../base/platform.ts";
import { DEFAULT_LANGUAGE, type Language, languages } from "../../domain/add-ons/language.ts";
import {
	type AddOn,
	type AddOnChoices,
	addOnsByLanguage,
	allAddOns,
	choicesFor,
	defaultFor,
	findConflict,
	flagHelp,
	flagProblem,
	NONE,
	settleChoices,
} from "../../domain/add-ons/questions.ts";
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
import { folderBlocker, folderProblem, otherFiles } from "../../domain/game/scaffold.ts";
import { DEFAULT_START, emptyProblem, type Start, starts } from "../../domain/game/start.ts";
import { expandHome, parseNameAndPath, slugOf, withSluggedName } from "./parse-name-and-path.ts";
import { renderTitle } from "./title.ts";

const DEFAULT_APP_NAME = "my-game";

export interface CliResults {
	name: string;
	dir: string;
	git: boolean;
	install: boolean;
	json: boolean;
	language: Language;
	start: Start;
	/** The starter's add-ons; an empty project has none. */
	addOns: AddOnChoices;
	agents: AgentTool[];
	/** A person answers at a terminal: the prompt asked, so later steps may ask too. */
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
	const names = ["json", "git", "install", "language", "start", "agents", ...allAddOns.map((addOn) => addOn.name)];
	return names
		.filter((name) => process.env[`npm_config_${name}`] !== undefined)
		.map((name) => (name === "git" || name === "install" ? `--no-${name}` : `--${name}`));
}

function flagsConflict(given: Language | undefined, addOns: Partial<AddOnChoices>): string | undefined {
	const candidates = given === undefined ? languages.map((language) => language.value) : [given];
	const problems = candidates
		.filter((language) => flagProblem(language, addOns) === undefined)
		.map((language) => findConflict(language, choicesFor(language, addOns)));
	return problems.length > 0 && problems.every((problem) => problem !== undefined) ? problems[0] : undefined;
}

/**
 * The recommended setup, one line per question with the other libraries it offers, then what every
 * game of the language has anyway, for the note shown before the person takes it. Leaving a part
 * out is offered only when choosing each part.
 */
export function stackNote(language: Language, stack: readonly AddOn[], chosen: AddOnChoices): string {
	const always = languages.find((option) => option.value === language)?.included ?? "";
	const rows = stack.map((addOn) => {
		const value = chosen[addOn.name];
		const picked = addOn.choices.find((choice) => choice.value === value)?.label ?? "None";
		const others = addOn.choices.filter((choice) => choice.value !== value).map((choice) => choice.label);
		const topic = (addOn.topic[0]?.toUpperCase() ?? "") + addOn.topic.slice(1);
		return [topic, picked, others.length > 0 ? `or ${others.join(", ")}` : ""] as const;
	});
	const width = Math.max(...rows.map(([topic]) => topic.length), "Always".length);
	const line = (topic: string, text: string) => `${pc.dim(topic.padEnd(width))}  ${text}`;
	return [
		...rows.map(([topic, picked, also]) => line(topic, also === "" ? picked : `${picked}  ${pc.dim(also)}`)),
		line("Always", always),
	].join("\n");
}

function answerProblem(input: string, name: string | undefined): string | undefined {
	const parsed = parseNameAndPath(input);
	return nameProblem(name ?? parsed.name) ?? folderBlocker(parsed.dir);
}

/** A word that can be pasted into a shell as it is. */
const shellWord = (word: string) => (/^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replace(/'/g, "'\\''")}'`);

/**
 * The command as it was run, with the game's folder swapped for a new one inside the full folder:
 * what the refusal offers when there is no terminal to ask at.
 */
function commandInside(typedFolder: string | undefined, inside: string): string {
	const args = process.argv.slice(2);
	const at = typedFolder === undefined ? -1 : args.indexOf(typedFolder);
	if (at === -1) args.unshift(inside);
	else args[at] = inside;
	return ["create-baseplate", ...args.map(shellWord)].join(" ");
}

/**
 * Reads the options from flags, and asks for what's missing when a person runs it in a terminal.
 * With --yes, --json or no terminal (an agent, CI), it asks nothing and takes the defaults.
 */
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
  add           in a game, change its add-ons: player data, state, UI (create-baseplate add --help)
  adopt [dir]   add Baseplate to a Roblox project you already have (create-baseplate adopt --help)
  sync          in a game, bring its agent files up to this version (create-baseplate sync --help)
  upgrade       in a game, move it to this version, then install and check (create-baseplate upgrade --help)
  doc [topic]   print a page of the docs, offline; without a topic, list them
  doctor        check this machine, and a game, and say how to fix what's wrong (create-baseplate doctor --help)
  help          print this

To create a game in a folder named like a command, write ./add, ./adopt, ./sync, ./upgrade, ./doc, ./doctor or ./help.`,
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
	for (const addOn of allAddOns) {
		program.addOption(new Option(`--${addOn.name} <${addOn.valueName}>`, flagHelp(addOn.name)));
	}
	program.version(version).exitOverride();
	const taken = flagsNpmTook();
	if (taken.length > 0) {
		const message = `npm read ${taken.join(", ")} as its own option${taken.length > 1 ? "s" : ""}, so create-baseplate never got ${taken.length > 1 ? "them" : "it"}. With npm, put the flags after --: npm create baseplate@latest my-game -- --yes`;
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
		allAddOns
			.map((addOn) => [addOn.name, opts[addOn.name]] as const)
			.filter((entry): entry is readonly [string, string] => typeof entry[1] === "string"),
	);
	// With --name the folder may be named anything; without it, the folder's name names the game.
	const named = (typed: string) => (flags.name === undefined ? withSluggedName(typed) : typed);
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
	// The name the folder gives the game, when it is made in the current one.
	let hereName: string | undefined;
	const { install } = flags;
	const settle = (language: Language) => {
		const settled = settleChoices(language, givenAddOns);
		return "problem" in settled ? refuse(settled.problem) : settled.choices;
	};
	const languageGiven = flags.language !== undefined;
	if (ask) {
		const fits = languages.filter((option) => flagProblem(option.value, givenAddOns) === undefined);
		const problem = flagProblem(
			languageGiven || fits.length === 0 ? language : (fits[0]?.value ?? language),
			givenAddOns,
		);
		if (problem !== undefined) refuse(problem);
	}
	const existing = given === undefined ? undefined : detectProject(parseNameAndPath(given).dir);
	if (
		ask &&
		given !== undefined &&
		existing !== undefined &&
		adoptionProblem(existing, undefined, parseNameAndPath(given).dir) === undefined
	) {
		const { dir } = parseNameAndPath(given);
		p.intro(pc.inverse(" create-baseplate "));
		const answer = await p.select({
			message: `${dir} already holds a Roblox project. What should Baseplate do?`,
			options: ADOPTION_CHOICES.map((choice) => ({ ...choice })),
		});
		if (p.isCancel(answer) || answer === "new") {
			p.cancel("Run create-baseplate again with a new folder for the game.");
			process.exit(p.isCancel(answer) ? 1 : 0);
		}
		return { dir, adoption: answer as "agents" | "tools", install: flags.install, json: false };
	}
	// Adopting an existing project needs none of the tools that limit the platforms; a new game does.
	const unsupported = platformProblem();
	if (unsupported !== undefined) refuse(unsupported);
	if (ask && given !== undefined) {
		const problem = answerProblem(given, flags.name) ?? flagsConflict(flags.language, givenAddOns);
		if (problem !== undefined) refuse(problem);
	}
	const givenAgents = flags.agents === undefined ? undefined : parseAgentTools(flags.agents);
	if (typeof givenAgents === "string") refuse(givenAgents);
	const detected = detectAgentTools();
	let agents: AgentTool[] =
		(givenAgents as AgentTool[] | undefined) ?? (detected.length > 0 ? detected : ALL_AGENT_TOOLS);
	let chosen: AddOnChoices;
	let git = flags.git;
	if (ask) {
		const title = renderTitle();
		if (title !== undefined) console.log(title);
		p.intro(pc.inverse(" create-baseplate "));
		const cancelled = (value: unknown) => {
			if (!p.isCancel(value)) return;
			p.cancel("Cancelled.");
			process.exit(1);
		};
		let target = given;
		let typedName = false;
		// A folder that has nothing yet can take the game, named after it.
		const hereSlug = slugOf(path.basename(process.cwd()));
		if (
			target === undefined &&
			nameProblem(flags.name ?? hereSlug) === undefined &&
			folderBlocker(process.cwd()) === undefined &&
			otherFiles(process.cwd()).length === 0
		) {
			const answer = await p.confirm({ message: `Create your game in this folder (${flags.name ?? hereSlug})?` });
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
			// A folder with files can't hold the game: its first commit would take them too.
			const slug = flags.name ?? name;
			const shown = path.relative(process.cwd(), folder);
			const where = shown === "" ? undefined : shown.startsWith("..") || path.isAbsolute(shown) ? folder : shown;
			const inside = where === undefined ? slug : path.join(where, slug);
			// A name typed into the question most likely meant a new folder, not one inside a namesake.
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
				options: languages
					.filter((option) => flagProblem(option.value, givenAddOns) === undefined)
					.map(({ value, label }) => ({ value, label })),
			});
			cancelled(answer);
			language = answer as Language;
		}
		// Flags that cannot go together are refused before the next question.
		const settled = settle(language);
		// Flags for a starter's libraries imply the starter, so there is nothing to ask.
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
		const choose = async (addOn: AddOn) => {
			const recommended = defaultFor(language, addOn, picked);
			const fits = addOn.choices.filter(
				(choice) => findConflict(language, { ...picked, [addOn.name]: choice.value }) === undefined,
			);
			const [only] = fits;
			if (only === undefined) {
				picked[addOn.name] = recommended;
				return;
			}
			if (fits.length === 1 && !addOn.allowNone) {
				picked[addOn.name] = only.value;
				if (addOn.onlyFit !== undefined && givenAddOns[addOn.name] === undefined) p.log.info(addOn.onlyFit);
				return;
			}
			if (fits.length === 1 && addOn.allowNone) {
				const yes = await p.confirm({ message: addOn.question, initialValue: recommended !== NONE });
				cancelled(yes);
				picked[addOn.name] = yes === true ? only.value : NONE;
				return;
			}
			const answer = await p.select({
				message: addOn.question,
				initialValue: recommended,
				options: [
					...fits.map(({ value, label }) => ({ value, label })),
					...(addOn.allowNone ? [{ value: NONE, label: "None" }] : []),
				],
			});
			cancelled(answer);
			picked[addOn.name] = answer as string;
		};
		const unanswered =
			start === "empty" ? [] : addOnsByLanguage[language].filter((addOn) => givenAddOns[addOn.name] === undefined);
		// A default of a question not yet asked must not rule out a choice of an earlier one.
		for (const addOn of unanswered.filter((addOn) => addOn.group === "shape")) delete picked[addOn.name];
		for (const addOn of unanswered.filter((addOn) => addOn.group === "shape")) await choose(addOn);
		const stack = unanswered.filter((addOn) => addOn.group === "stack");
		if (stack.length > 0) {
			for (const addOn of stack) picked[addOn.name] = defaultFor(language, addOn, picked);
			p.note(stackNote(language, stack, picked), "Recommended setup");
			const take = await p.confirm({ message: "Would you like to use the recommended setup?" });
			cancelled(take);
			if (take === false) {
				// Only earlier answers may rule a choice out: a later question's default, such as Reflex, mustn't hide Vide.
				for (const addOn of stack) delete picked[addOn.name];
				for (const addOn of stack) await choose(addOn);
			}
		}
		if (givenAgents === undefined) {
			const answer = await p.multiselect({
				message: `Which coding agents will you use? ${detected.length > 0 ? "The ones installed here are picked" : "None found installed here, so all are picked"}; AGENTS.md and the skills serve every agent.`,
				options: AGENT_TOOLS.map(({ value, label }) => ({ value, label })),
				initialValues: agents,
				required: false,
			});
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
			// Without a terminal nothing asks, so the refusal gives the command that does it.
			const inside = path.join(input, flags.name ?? name);
			const retry = folderProblem(path.join(folder, flags.name ?? name)) === undefined && otherFiles(folder).length > 0;
			refuse(
				retry
					? `${full}\nTo create the game in a new folder inside it, run: ${commandInside(program.args[0], inside)}`
					: full,
			);
		}
		chosen = start === "empty" ? {} : settle(language);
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

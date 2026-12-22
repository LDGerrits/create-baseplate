#!/usr/bin/env node
import fs from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { cliCommand, shellWord } from "./base/cli-command.ts";
import { printJsonError } from "./base/logger.ts";
import { DOCS_DIR } from "./base/template.ts";
import { oneTypoFrom } from "./base/typo.ts";
import { adopt, runAdopt } from "./commands/adopt/adopt-command.ts";
import { runCreate } from "./commands/create/create-command.ts";
import { runDoc } from "./commands/doc/doc-command.ts";
import { runDoctor } from "./commands/doctor/doctor-command.ts";
import { runSetup, SETUP_HELP } from "./commands/setup/setup-command.ts";
import { runSync, SYNC_HELP } from "./commands/sync/sync-command.ts";
import { runUpgrade, UPGRADE_HELP } from "./commands/upgrade/upgrade-command.ts";
import { NODE_FIX, nodeProblem } from "./domain/doctor/machine.ts";

const { version, engines } = createRequire(import.meta.url)("../package.json") as {
	version: string;
	engines: { node: string };
};
const keepToolingTests = process.env.BASEPLATE_TOOLING_TESTS === "1";
const here = process.cwd();

/** What other tools' commands are here: creating a game takes none. */
const ELSEWHERE = new Map([
	["update", "upgrade"],
	["version", "--version"],
	["create", ""],
	["init", ""],
	["new", ""],
]);

interface CliCommand {
	/** Its arguments, as `--help` lists them. */
	args?: string;
	about: string;
	/** For a command that takes these flags alone; one without them reads its arguments itself. */
	flags?: string[];
	usage?: string;
	/** The exit code, or nothing for a process that ends by itself. */
	run(args: string[]): number | undefined | Promise<number | undefined>;
}

const COMMANDS: Record<string, CliCommand> = {
	setup: {
		about: "in a game whose tools aren't installed, install them and make the first commit",
		flags: [],
		usage: SETUP_HELP,
		run: () => runSetup(here),
	},
	adopt: {
		args: " [dir]",
		about: "add Baseplate to a Roblox project you already have (adopt --help)",
		run: (args) => runAdopt(version, args),
	},
	sync: {
		about: "in a game, bring its agent files up to this version (sync --help)",
		flags: ["--check"],
		usage: SYNC_HELP,
		run: (args) =>
			runSync(here, version, args.includes("--check") ? "check" : "sync", keepToolingTests) === "done" ? 0 : 1,
	},
	upgrade: {
		about: "in a game, move it to this version, then install and check; mise run upgrade there runs the latest",
		flags: [],
		usage: UPGRADE_HELP,
		run: () => {
			const changelog = fileURLToPath(new URL("../CHANGELOG.md", import.meta.url));
			return runUpgrade(here, version, () => runSync(here, version, "upgrade", keepToolingTests), changelog);
		},
	},
	doc: {
		args: " [topic]",
		about: "print a page of the docs, offline; without a topic, list them",
		run: (args) => runDoc(DOCS_DIR, args),
	},
	doctor: {
		about: "check this machine, and a game, and say how to fix what's wrong (doctor --help)",
		run: (args) => runDoctor(engines.node, args),
	},
	help: {
		about: "print this",
		run: () => {
			process.argv[2] = "--help";
			return create();
		},
	},
};
const names = Object.keys(COMMANDS);

async function create(): Promise<number | undefined> {
	const folders = names.map((name) => `./${name}`);
	const otherCommands = `Other commands:
${Object.entries(COMMANDS)
	.map(([name, { args = "", about }]) => `  ${(name + args).padEnd(14)}${about}`)
	.join("\n")}

To create a game in a folder named like a command, write ${folders.slice(0, -1).join(", ")} or ${folders.at(-1)}.`;
	const handoff = await runCreate(version, keepToolingTests, otherCommands);
	return handoff === undefined ? undefined : adopt(version, handoff);
}

const [typed, ...rest] = process.argv.slice(2);
const command = typed !== undefined && names.includes(typed) ? COMMANDS[typed] : undefined;

const refuse = (message: string, code: number): never => {
	if (rest.includes("--json") || typed === "--json") printJsonError(message);
	else console.error(message);
	process.exit(code);
};

// doctor says what is wrong with Node itself.
const tooOld = typed === "doctor" ? undefined : nodeProblem(process.versions.node, engines.node);
if (tooOld !== undefined) refuse(`${tooOld} ${NODE_FIX}.`, 1);

if (command?.flags !== undefined) {
	const { usage, flags } = command;
	if (rest.includes("--help") || rest.includes("-h")) {
		console.log(usage);
		process.exit(0);
	}
	const unknown = rest.filter((arg) => !flags.includes(arg));
	if (unknown.length > 0) {
		refuse(
			`${typed} takes ${flags.length === 0 ? "no arguments" : `only ${flags.join(", ")}`}, not ${unknown.join(" ")}.`,
			1,
		);
	}
}

/** One letter off a command, or for a short one, its letters in another order or one more or fewer: `dco`, `docs`. */
// A short command is a likely game name with a letter more or less (dock, do), so only its letters swapped
// count, and its plural.
const typoOf = (typed: string, name: string) =>
	oneTypoFrom(typed, name) &&
	(name.length >= 4 || typed === `${name}s` || [...typed].sort().join("") === [...name].sort().join(""));
if (command === undefined && typed !== undefined && !/^-|[/\\.]/.test(typed) && !fs.existsSync(typed)) {
	const word = typed.toLowerCase();
	const meant = ELSEWHERE.get(word) ?? names.find((name) => name === word || typoOf(word, name));
	if (meant !== undefined) {
		const instead = meant || rest.map((arg) => shellWord(arg)).join(" ") || "my-game";
		refuse(
			`There's no command "${typed}": did you mean ${cliCommand(instead)}? To create a game in a folder named ${typed}, write ./${typed}.`,
			2,
		);
	}
}
const code = await (command === undefined ? create() : command.run(rest));
if (code !== undefined) process.exit(code);

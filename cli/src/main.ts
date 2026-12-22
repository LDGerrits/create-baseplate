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

const COMMANDS = ["setup", "adopt", "sync", "upgrade", "doc", "doctor", "help"];
/** What other tools' commands are here: creating a game takes none. */
const ELSEWHERE = new Map([
	["update", "upgrade"],
	["version", "--version"],
	["create", ""],
	["init", ""],
	["new", ""],
]);

const [command, ...rest] = process.argv.slice(2);
const json = rest.includes("--json") || command === "--json";

const refuse = (message: string, code: number): never => {
	if (json) printJsonError(message);
	else console.error(message);
	process.exit(code);
};

// doctor says what is wrong with Node itself.
const tooOld = command === "doctor" ? undefined : nodeProblem(process.versions.node, engines.node);
if (tooOld !== undefined) refuse(`${tooOld} ${NODE_FIX}.`, 1);

/** The flags of the commands without options of their own beyond these, which refuse any other. */
const FLAGS: Record<string, string[]> = { setup: [], sync: ["--check"], upgrade: [] };
const flags = command === undefined ? undefined : FLAGS[command];
if (command !== undefined && flags !== undefined) {
	const usage = { setup: SETUP_HELP, sync: SYNC_HELP, upgrade: UPGRADE_HELP }[command];
	if (rest.includes("--help") || rest.includes("-h")) {
		console.log(usage);
		process.exit(0);
	}
	const unknown = rest.filter((arg) => !flags.includes(arg));
	if (unknown.length > 0) {
		refuse(
			`${command} takes ${flags.length === 0 ? "no arguments" : `only ${flags.join(", ")}`}, not ${unknown.join(" ")}.`,
			1,
		);
	}
}
if (command === "help") process.argv[2] = "--help";
if (command === "setup") process.exit(await runSetup(process.cwd()));
if (command === "sync") process.exit(runSync(process.cwd(), version, rest.includes("--check"), keepToolingTests));
if (command === "upgrade") {
	process.exit(
		runUpgrade(
			process.cwd(),
			version,
			() => runSync(process.cwd(), version, false, keepToolingTests),
			fileURLToPath(new URL("../CHANGELOG.md", import.meta.url)),
		),
	);
}

/** One letter off a command, or for a short one, its letters in another order or one more or fewer: `dco`, `docs`. */
// A short command is a likely game name with a letter more or less (dock, do), so only its letters swapped
// count, and its plural.
const typoOf = (typed: string, name: string) =>
	oneTypoFrom(typed, name) &&
	(name.length >= 4 || typed === `${name}s` || [...typed].sort().join("") === [...name].sort().join(""));
const meant =
	command === undefined || command.startsWith("-") || /[/\\.]/.test(command) || fs.existsSync(command)
		? undefined
		: (ELSEWHERE.get(command) ?? COMMANDS.find((name) => typoOf(command.toLowerCase(), name)));
if (meant !== undefined) {
	const instead = meant || rest.map((arg) => shellWord(arg)).join(" ") || "my-game";
	refuse(
		`There's no command "${command}": did you mean ${cliCommand(instead)}? To create a game in a folder named ${command}, write ./${command}.`,
		2,
	);
}
if (command === "doc") process.exit(runDoc(DOCS_DIR, rest));
if (command === "doctor") process.exit(runDoctor(engines.node, rest));
if (command === "adopt") process.exit(await runAdopt(version, rest));
const handoff = await runCreate(version, keepToolingTests);
if (handoff !== undefined) process.exit(await adopt(version, handoff));

#!/usr/bin/env node
import fs from "node:fs";
import { createRequire } from "node:module";
import { DOCS_DIR } from "./base/template.ts";
import { oneTypoFrom } from "./base/typo.ts";
import { ADD_HELP, runAdd } from "./commands/add/add-command.ts";
import { adopt, runAdopt } from "./commands/adopt/adopt-command.ts";
import { runCreate } from "./commands/create/create-command.ts";
import { runDoc } from "./commands/doc/doc-command.ts";
import { runDoctor } from "./commands/doctor/doctor-command.ts";
import { runSetup, SETUP_HELP } from "./commands/setup/setup-command.ts";
import { runSync, SYNC_HELP } from "./commands/sync/sync-command.ts";
import { runUpgrade, UPGRADE_HELP } from "./commands/upgrade/upgrade-command.ts";

const { version, engines } = createRequire(import.meta.url)("../package.json") as {
	version: string;
	engines: { node: string };
};
const keepToolingTests = process.env.BASEPLATE_TOOLING_TESTS === "1";

const COMMANDS = ["setup", "add", "adopt", "sync", "upgrade", "doc", "doctor", "help"];

const [command, ...rest] = process.argv.slice(2);

if (command === "help") process.argv[2] = "--help";
if (command === "setup") {
	if (rest.includes("--help") || rest.includes("-h")) {
		console.log(SETUP_HELP);
		process.exit(0);
	}
	process.exit(await runSetup(process.cwd()));
}
if (command === "sync") {
	if (rest.includes("--help") || rest.includes("-h")) {
		console.log(SYNC_HELP);
		process.exit(0);
	}
	process.exit(runSync(process.cwd(), version, rest.includes("--check"), keepToolingTests));
}
if (command === "upgrade") {
	if (rest.includes("--help") || rest.includes("-h")) {
		console.log(UPGRADE_HELP);
		process.exit(0);
	}
	process.exit(runUpgrade(process.cwd(), version, () => runSync(process.cwd(), version, false, keepToolingTests)));
}
const meant =
	command === undefined || command.startsWith("-") || /[/\\.]/.test(command) || fs.existsSync(command)
		? undefined
		: COMMANDS.find((name) => name.length >= 4 && oneTypoFrom(command.toLowerCase(), name));
if (meant !== undefined) {
	const message = `There's no command "${command}": did you mean create-baseplate ${meant}? To create a game in a folder named ${command}, write ./${command}.`;
	if (rest.includes("--json")) console.log(JSON.stringify({ ok: false, error: message }));
	else console.error(message);
	process.exit(2);
}
if (process.argv[2] === "doc") process.exit(runDoc(DOCS_DIR, process.argv.slice(3)));
if (process.argv[2] === "doctor") process.exit(runDoctor(engines.node, process.argv.slice(3)));
if (command === "add") {
	if (rest.includes("--help") || rest.includes("-h")) {
		console.log(ADD_HELP);
		process.exit(0);
	}
	process.exit(await runAdd(version, rest, keepToolingTests));
}
if (process.argv[2] === "adopt") process.exit(await runAdopt(version, process.argv.slice(3)));
const handoff = await runCreate(version, keepToolingTests);
if (handoff !== undefined) process.exit(await adopt(version, handoff));

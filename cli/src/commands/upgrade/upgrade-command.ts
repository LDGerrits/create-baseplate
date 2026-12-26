import fs from "node:fs";
import path from "node:path";
import { changesSince, isNewer, UPGRADE_COMMAND } from "../../../template/shared/.baseplate/tooling/lib/updates.ts";
import { runShown } from "../../base/run.ts";
import { isLanguage } from "../../domain/add-ons/language.ts";
import { syncRoots, TOOLING_DIR } from "../../domain/agent-files/agent-files.ts";
import { changedFiles } from "../../domain/game/git.ts";
import { installSteps } from "../../domain/game/install-dependencies.ts";
import { readOrigin } from "../../domain/game/origin.ts";
import { kitOf } from "../../domain/kit/kit.ts";
import { PIN_FILES } from "../../domain/kit/pins.ts";
import { syncFiles } from "./sync-files.ts";

export const UPGRADE_HELP = `Usage: create-baseplate upgrade [--files-only | --check]

Run in a game create-baseplate made or adopted: moves it to this version. mise run upgrade there runs the
latest one's.

Prints what changed in create-baseplate since the game's version, updates the game's files, installs the
new tools and packages, runs the check, and says which engine specs now pass offline. Review what changed
with git diff, then commit it.

Of the files, it brings the agent files (AGENTS.md, skills, the agent tools' settings) up to this
version's, keeping the game's own edits, and replaces the tooling (.baseplate/tooling, which holds
Baseplate's tasks). Each tool and package version the game left as Baseplate pinned it (mise.toml,
wally.toml, package.json) moves to this version's; one the game changed stays, but for the tools the
tooling runs, such as Rojo, which always move. Where both changed the same lines, the game's file stays,
and <file>.baseplate-new is the merge to finish by hand.

Options:
  --files-only  update the files and stop, without installing or checking
  --check       change nothing; exit 1 when the files aren't this version's`;

export const UPGRADE_FLAGS = ["--files-only", "--check"];

const upgradedFiles = (language: string) =>
	isLanguage(language)
		? [...syncRoots(kitOf(language)), TOOLING_DIR, ...PIN_FILES, "mise.lock", "wally.lock", "pnpm-lock.yaml"]
		: [];

export function runUpgrade(input: {
	dir: string;
	version: string;
	flags: string[];
	changelog: string;
	keepToolingTests: boolean;
}): number {
	const { dir, version, flags, changelog, keepToolingTests } = input;
	const only = flags.includes("--check") ? "check" : flags.includes("--files-only") ? "files" : undefined;
	if (only !== undefined) return syncFiles(dir, version, only, keepToolingTests) === "done" ? 0 : 1;
	const origin = readOrigin(dir);
	if (origin === undefined) {
		console.error("✗ No game here: run upgrade in the top folder of a game create-baseplate made or adopted.");
		return 1;
	}
	const from = origin.version;
	if (isNewer(from, version)) {
		console.error(
			`✗ This game is on create-baseplate ${from}, newer than this one (${version}): run the latest, \`${UPGRADE_COMMAND}\`.`,
		);
		return 1;
	}
	const unsaved = from === version ? [] : changedFiles(dir, upgradedFiles(origin.language));
	if (unsaved.length > 0) {
		console.error(
			`✗ The upgrade changes files you have edits in that aren't committed: ${unsaved.join(", ")}. Commit or stash them first, so git can undo the upgrade without them.`,
		);
		return 1;
	}
	console.log(
		from === version
			? `The game is on create-baseplate ${version} already: making sure its files are this version's.`
			: `Upgrading the game from create-baseplate ${from} to ${version}.`,
	);
	const changes =
		from === version || !fs.existsSync(changelog)
			? undefined
			: changesSince(fs.readFileSync(changelog, "utf8"), from, version);
	if (changes !== undefined) console.log(`\nWhat changed in create-baseplate since ${from}:\n\n${changes}\n`);
	if (syncFiles(dir, version, "upgrade", keepToolingTests) === "failed") return 1;
	// A clash fails the check, which names it, when everything else is done.
	for (const args of [...installSteps(dir), ["run", "check"]]) {
		const step = runShown("mise", args, dir);
		if (step.status !== 0) {
			const why = step.error === undefined ? "" : `: ${step.error} (is mise installed? https://mise.jdx.dev)`;
			console.error(
				`✗ mise ${args.join(" ")} failed${why}. Fix what it says, then run \`${UPGRADE_COMMAND}\` again: it goes on from here.`,
			);
			return 1;
		}
	}
	// r-engine may emulate what an engine spec needed Roblox for; this says which pass now and fails nothing.
	runShown("mise", ["run", "test", "--engine-specs"], dir);
	console.log(`The game is on create-baseplate ${version}. Review what changed with git diff, then commit it.`);
	return 0;
}

import fs from "node:fs";
import path from "node:path";
import { changesSince, isNewer, UPGRADE_COMMAND } from "../../../template/shared/.baseplate/tooling/lib/updates.ts";
import { runShown } from "../../base/run.ts";
import { isLanguage } from "../../domain/add-ons/language.ts";
import { type Synced, syncRoots, TOOLING_DIR } from "../../domain/agent-files/agent-files.ts";
import { changedFiles } from "../../domain/game/git.ts";
import { readOrigin } from "../../domain/game/origin.ts";
import { kitOf } from "../../domain/kit/kit.ts";
import { PIN_FILES } from "../../domain/kit/pins.ts";

export const UPGRADE_HELP = `Usage: create-baseplate upgrade

Run in a game: moves it to this version. mise run upgrade there runs the latest one's.

Prints what changed in create-baseplate since the game's version, then does what sync does (sync --help),
installs the new tools and packages, runs the check, and says which engine specs now pass offline. Review
what changed with git diff, then commit it.`;

const upgradedFiles = (language: string) =>
	isLanguage(language)
		? [...syncRoots(kitOf(language)), TOOLING_DIR, ...PIN_FILES, "mise.lock", "wally.lock", "pnpm-lock.yaml"]
		: [];

export function runUpgrade(dir: string, version: string, sync: () => Synced, changelog: string): number {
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
	// The sync may have moved a created game's npm packages, which its frozen install would refuse. A project that
	// existed before Baseplate keeps its own, and installs them with its own package manager in `mise run install`.
	const relock =
		origin.adopted === undefined && fs.existsSync(path.join(dir, "package.json"))
			? [["x", "--", "pnpm", "install", "--no-frozen-lockfile"]]
			: [];
	if (sync() === "failed") return 1;
	// A clash fails the check, which names it, when everything else is done.
	for (const args of [["install"], ...relock, ["run", "install"], ["run", "check"]]) {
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

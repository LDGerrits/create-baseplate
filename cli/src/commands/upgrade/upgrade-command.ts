import fs from "node:fs";
import path from "node:path";
import { changesSince, isNewer } from "../../../template/shared/.baseplate/tooling/lib/updates.ts";
import { runShown } from "../../base/run.ts";
import { readOrigin } from "../../domain/game/origin.ts";

export const UPGRADE_HELP = `Usage: create-baseplate upgrade

Run in a game, with the create-baseplate to move it to: mise run upgrade, which runs pnpm dlx create-baseplate@latest upgrade.
Brings the game to this version as create-baseplate sync does (its agent files, its tooling, and every
tool and package version the game left as Baseplate pinned it, moved to this version's), then installs
(mise install, pnpm install where the game has a package.json, mise run install) and runs the check
(mise run check). It prints what changed
in create-baseplate since the game's version, and runs the game's engine specs offline
(mise run test --engine-specs) to say which pass in the new r-engine. Review what changed with
git diff, then commit it.`;

export function runUpgrade(dir: string, version: string, sync: () => number, changelog: string): number {
	const origin = readOrigin(dir);
	if (origin === undefined) {
		console.log("✗ No game here: run create-baseplate upgrade in a game created by create-baseplate.");
		return 1;
	}
	const from = origin.version;
	if (from !== undefined && isNewer(from, version)) {
		console.log(
			`✗ This game is on create-baseplate ${from}, newer than this one (${version}): run the latest, mise run upgrade.`,
		);
		return 1;
	}
	console.log(
		from === version
			? `The game is on create-baseplate ${version} already: making sure its files are this version's.`
			: `Upgrading the game from create-baseplate ${from ?? "an unrecorded version"} to ${version}.`,
	);
	const changes =
		from === undefined || from === version || !fs.existsSync(changelog)
			? undefined
			: changesSince(fs.readFileSync(changelog, "utf8"), from, version);
	if (changes !== undefined) console.log(`\nWhat changed in create-baseplate since ${from}:\n\n${changes}\n`);
	const synced = sync();
	if (synced !== 0) {
		console.log(
			"✗ The sync stopped: do what it says above (merge each *.baseplate-new file it names, then delete it), then run mise install, mise run install and mise run check.",
		);
		return synced;
	}
	// The sync may have moved the game's npm packages, which its frozen install would refuse.
	const npmRelock = fs.existsSync(path.join(dir, "package.json"))
		? [["x", "--", "pnpm", "install", "--no-frozen-lockfile"]]
		: [];
	for (const args of [["install"], ...npmRelock, ["run", "install"], ["run", "check"]]) {
		const step = runShown("mise", args, dir);
		if (step.status !== 0) {
			const why = step.error === undefined ? "" : `: ${step.error} (is mise installed? https://mise.jdx.dev)`;
			console.log(
				`✗ mise ${args.join(" ")} failed${why}. Fix it, then run the steps after it: mise install, mise run install, mise run check.`,
			);
			return 1;
		}
	}
	// r-engine may emulate what an engine spec needed Roblox for; this says which pass now and fails nothing.
	runShown("mise", ["run", "test", "--engine-specs"], dir);
	console.log(`The game is on create-baseplate ${version}. Review what changed with git diff, then commit it.`);
	return 0;
}

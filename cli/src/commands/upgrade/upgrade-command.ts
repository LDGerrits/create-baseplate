import fs from "node:fs";
import path from "node:path";
import { changesSince, isNewer, UPGRADE_COMMAND } from "../../../template/shared/.baseplate/tooling/lib/updates.ts";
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
	const steps = [["install"], ...relock, ["run", "install"], ["run", "check"]];
	const shown = (from: number) =>
		steps
			.slice(from)
			.map((args) => `mise ${args.join(" ")}`)
			.join(", ");
	const synced = sync();
	if (synced !== 0) {
		console.error(
			`✗ The sync stopped: do what it says above (merge each *.baseplate-new file it names, then delete it), then run ${shown(0)}.`,
		);
		return synced;
	}
	for (const [at, args] of steps.entries()) {
		const step = runShown("mise", args, dir);
		if (step.status !== 0) {
			const why = step.error === undefined ? "" : `: ${step.error} (is mise installed? https://mise.jdx.dev)`;
			console.error(`✗ mise ${args.join(" ")} failed${why}. Fix it, then run it and the steps after it: ${shown(at)}.`);
			return 1;
		}
	}
	// r-engine may emulate what an engine spec needed Roblox for; this says which pass now and fails nothing.
	runShown("mise", ["run", "test", "--engine-specs"], dir);
	console.log(`The game is on create-baseplate ${version}. Review what changed with git diff, then commit it.`);
	return 0;
}

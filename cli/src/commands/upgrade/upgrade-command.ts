import { runShown } from "../../base/run.ts";
import { readOrigin } from "../../domain/game/origin.ts";

export const UPGRADE_HELP = `Usage: create-baseplate upgrade

Run in a game, with the create-baseplate to move it to: pnpm dlx create-baseplate@latest upgrade.
Brings the game to this version as create-baseplate sync does (its agent files, its tooling, and the
tools the tooling runs, such as Rojo, ree and rur, at the versions this tooling was built for), then
installs (mise install, mise run install) and runs the check (mise run check). Review what changed
with git diff, then commit it.`;

/** A version's numbers, for comparing: `1.2.3-rc.1` is 1, 2, 3. */
const numbers = (version: string) => version.split(/[-+]/)[0]?.split(".").map(Number) ?? [];

/** Whether version `a` is newer than `b`. */
export function isNewer(a: string, b: string): boolean {
	const [x, y] = [numbers(a), numbers(b)];
	for (let i = 0; i < Math.max(x.length, y.length); i++) {
		const diff = (x[i] ?? 0) - (y[i] ?? 0);
		if (diff !== 0) return diff > 0;
	}
	return false;
}

/**
 * `create-baseplate upgrade`, run in a game: `sync` (the sync command, brought to this version), then install
 * and check. Returns the exit code.
 */
export function runUpgrade(dir: string, version: string, sync: () => number): number {
	const origin = readOrigin(dir);
	if (origin === undefined) {
		console.log("✗ No game here: run create-baseplate upgrade in a game created by create-baseplate.");
		return 1;
	}
	const from = origin.version;
	if (from !== undefined && isNewer(from, version)) {
		console.log(
			`✗ This game is on create-baseplate ${from}, newer than this one (${version}): run the latest, pnpm dlx create-baseplate@latest upgrade.`,
		);
		return 1;
	}
	console.log(
		from === version
			? `The game is on create-baseplate ${version} already: making sure its files are this version's.`
			: `Upgrading the game from create-baseplate ${from ?? "an unrecorded version"} to ${version}.`,
	);
	const synced = sync();
	if (synced !== 0) {
		console.log(
			"✗ The sync stopped: do what it says above (merge each *.baseplate-new file it names, then delete it), then run mise install, mise run install and mise run check.",
		);
		return synced;
	}
	for (const args of [["install"], ["run", "install"], ["run", "check"]]) {
		const step = runShown("mise", args, dir);
		if (step.status !== 0) {
			const why = step.error === undefined ? "" : `: ${step.error} (is mise installed? https://mise.jdx.dev)`;
			console.log(
				`✗ mise ${args.join(" ")} failed${why}. Fix it, then run the steps after it: mise install, mise run install, mise run check.`,
			);
			return 1;
		}
	}
	console.log(`The game is on create-baseplate ${version}. Review what changed with git diff, then commit it.`);
	return 0;
}

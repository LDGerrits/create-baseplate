import path from "node:path";
import { readOrigin } from "../game/origin.ts";
import { type Check, fail, warn } from "./check.ts";
import type { Host } from "./host.ts";

const SCRIPT = ".baseplate/tooling/scripts/doctor.ts";

/**
 * The checks of the game in `dir`, from the doctor in the game's own tooling, which knows its layout
 * and settings (`mise run doctor`). Nothing, when `dir` isn't a game. `seen` are the checks the
 * machine's part made: the game's repeat of them is dropped.
 */
export function gameChecks(host: Host, dir: string, seen: readonly Check[]): Check[] {
	if (readOrigin(dir) === undefined) return [];
	// Without mise the machine's checks already say so, and the game's can't run.
	if (!seen.some((check) => check.id === "mise" && check.status !== "fail")) return [];
	if (!host.exists(path.join(dir, SCRIPT))) {
		return [
			warn(
				"game",
				"This game's tooling is from a version without doctor, so its own checks can't run.",
				"pnpm dlx create-baseplate@latest sync",
			),
		];
	}
	const trust = host.run("mise", ["trust", "--show"], dir);
	if (trust.status === 0 && /:\s*untrusted\s*$/m.test(trust.stdout)) {
		return [fail("trust", "mise doesn't trust this game's folder, so it won't run its tasks.", "mise trust")];
	}
	const ran = host.run("mise", ["exec", "--", "node", SCRIPT, "--json"], dir);
	let checks: Check[] | undefined;
	try {
		checks = (JSON.parse(ran.stdout.slice(ran.stdout.indexOf("{"))) as { checks?: Check[] }).checks;
	} catch {}
	if (checks === undefined) return [warn("game", "The game's doctor didn't run.", "mise run doctor, to see why")];
	const known = new Set(seen.map((check) => check.id));
	return checks.filter((check) => !known.has(check.id));
}

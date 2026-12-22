import path from "node:path";
import { cliCommand } from "../../base/cli-command.ts";
import { readOrigin } from "../game/origin.ts";
import { KIT_INSTALLED } from "../game/scaffold.ts";
import { type Check, fail, warn } from "./check.ts";
import type { Host } from "./host.ts";

const SCRIPT = ".baseplate/tooling/scripts/doctor.ts";

export function gameChecks(host: Host, dir: string, seen: readonly Check[]): Check[] {
	const origin = readOrigin(dir);
	if (origin === undefined) return [];
	if (!seen.some((check) => check.id === "mise" && check.status !== "fail")) return [];
	const trust = host.run("mise", ["trust", "--show"], dir);
	if (trust.status === 0 && /:\s*untrusted\s*$/m.test(trust.stdout)) {
		const installed = host.exists(path.join(dir, KIT_INSTALLED));
		return [
			installed
				? fail("trust", "mise doesn't trust this game's folder, so it won't run its tasks.", "mise trust")
				: fail("trust", "This game's tools aren't installed yet.", cliCommand("setup", origin.version)),
		];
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

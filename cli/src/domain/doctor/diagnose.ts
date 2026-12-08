import type { Check } from "./check.ts";
import { gameChecks } from "./game.ts";
import type { Host } from "./host.ts";
import { machineChecks } from "./machine.ts";

export function diagnose(host: Host, dir: string, nodeRange: string): Check[] {
	const machine = machineChecks(host, dir, nodeRange);
	return [...machine, ...gameChecks(host, dir, machine)];
}

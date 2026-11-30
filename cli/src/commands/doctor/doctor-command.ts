import pc from "picocolors";
import { printJsonError } from "../../base/logger.ts";
import { type Check, passed, type Status } from "../../domain/doctor/check.ts";
import { diagnose } from "../../domain/doctor/diagnose.ts";
import { type Host, realHost } from "../../domain/doctor/host.ts";

export const DOCTOR_HELP = `Usage: create-baseplate doctor [--json]

Says what on this machine is ready for Baseplate and, for each problem, the command that fixes it:
Node, the platform, git and its identity, mise, the coding agents, Roblox Studio and Rojo's plugin.
In a game, it also runs the game's own checks (the same as mise run doctor): tools, packages,
generated files, the commit hook, .env keys, Studio's MCP server.

It exits with 1 only when something fails; a warning limits what works but doesn't stop it.

Options:
  --json  print { "ok": true, "checks": [{ "id", "status", "message", "fix" }] } for tools`;

const MARKS: Record<Status, (text: string) => string> = {
	ok: (text) => pc.green(text),
	warn: (text) => pc.yellow(text),
	fail: (text) => pc.red(text),
};
const SYMBOLS: Record<Status, string> = { ok: "✓", warn: "!", fail: "✗" };

export function summary(checks: readonly Check[]): string {
	const count = (status: Status) => checks.filter((check) => check.status === status).length;
	const [failed, warned] = [count("fail"), count("warn")];
	if (failed === 0 && warned === 0) return `Everything is ready (${checks.length} checks).`;
	const parts = [
		failed > 0 ? `${failed} failed` : undefined,
		warned > 0 ? `${warned} ${warned === 1 ? "warning" : "warnings"}` : undefined,
	];
	return `${parts.filter((part) => part !== undefined).join(", ")}, ${count("ok")} ok.`;
}

export function render(checks: readonly Check[]): string {
	const lines = checks.flatMap((check) => [
		`${MARKS[check.status](SYMBOLS[check.status])} ${check.message}`,
		...(check.fix === undefined || check.status === "ok" ? [] : [`    fix: ${check.fix}`]),
	]);
	return [...lines, "", summary(checks)].join("\n");
}

/**
 * `create-baseplate doctor [--json]`: what on this machine, and in the game in `dir`, is ready, and
 * the fix for each problem. Returns the exit code: 1 when a check fails.
 */
export function runDoctor(
	nodeRange: string,
	args: readonly string[],
	dir = process.cwd(),
	host: Host = realHost,
): number {
	if (args.includes("--help") || args.includes("-h")) {
		console.log(DOCTOR_HELP);
		return 0;
	}
	const json = args.includes("--json");
	const extra = args.filter((arg) => arg !== "--json");
	if (extra.length > 0) {
		const message = "create-baseplate doctor takes only --json.";
		if (json) printJsonError(message);
		else console.error(message);
		return 1;
	}
	const checks = diagnose(host, dir, nodeRange);
	if (json) console.log(JSON.stringify({ ok: passed(checks), checks }));
	else console.log(render(checks));
	return passed(checks) ? 0 : 1;
}

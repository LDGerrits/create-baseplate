// Run once by `create-baseplate adopt`, on a project whose code was written before the check existed:
// runs the check without writing fixes, turns off each step that fails on the project's own code
// (package.json's `baseplate.check.off`, with the reason), and runs it again, since a step that
// failed held back the ones after it, until it passes. Nothing in the project's code changes. The
// user turns a step back on by deleting its line once the code passes; the check names those that
// are off each time it passes, and `mise run doctor` lists them.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gameRoot } from "../hooks/game.ts";
import { readCheckOff } from "./rules.ts";

export const REASON = "failing when adopted";
const MOST_ROUNDS = 12;

/** package.json's text with `steps` turned off in baseplate.check.off, in the file's own indentation. */
export function withStepsOff(text: string, steps: string[], reason = REASON): string {
	const indent = /^([ \t]+)"/m.exec(text)?.[1] ?? "\t";
	const pkg = JSON.parse(text) as { baseplate?: { check?: { off?: Record<string, string> } } };
	const baseplate = pkg.baseplate ?? {};
	const off = { ...baseplate.check?.off };
	for (const step of steps) off[step] ??= reason;
	pkg.baseplate = { ...baseplate, check: { ...baseplate.check, off } };
	return `${JSON.stringify(pkg, undefined, indent)}\n`;
}

if (import.meta.main) {
	const root = gameRoot();
	const packageJson = path.join(root, "package.json");
	const turnedOff: string[] = [];
	let passed = false;
	let last = "";
	for (let round = 0; round < MOST_ROUNDS && !passed; round++) {
		const report = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-baseline-")), "failed.json");
		const result = spawnSync("node", [".baseplate/tooling/scripts/check.ts", "--ci", "--quiet", "--failed", report], {
			cwd: root,
			encoding: "utf8",
		});
		last = `${result.stdout}${result.stderr}`.trim();
		if (!fs.existsSync(report)) {
			// The check stopped before its steps (the packages, the generated files): nothing to record.
			console.error(`The check couldn't run, so nothing was turned off:\n${last}`);
			process.exit(1);
		}
		const { failed } = JSON.parse(fs.readFileSync(report, "utf8")) as { failed: string[] };
		fs.rmSync(path.dirname(report), { recursive: true, force: true });
		passed = failed.length === 0 && result.status === 0;
		const fresh = failed.filter((step) => !(step in readCheckOff(packageJson)));
		if (passed) break;
		if (fresh.length === 0) {
			console.error(`The check still fails, on something that isn't a step:\n${last}`);
			process.exit(1);
		}
		fs.writeFileSync(packageJson, withStepsOff(fs.readFileSync(packageJson, "utf8"), fresh));
		turnedOff.push(...fresh);
	}
	if (!passed) {
		console.error(`The check still fails after turning off ${turnedOff.join(", ")}:\n${last}`);
		process.exit(1);
	}
	console.log(JSON.stringify({ off: Object.keys(readCheckOff(packageJson)), turnedOff }));
}

// Run once by `create-baseplate adopt`, on a project whose code was written before the check existed:
// runs the check without writing fixes, turns off each step that fails on the project's own code
// (`check.off` in .baseplate/project.json, with the reason), and runs it again, since a step that
// failed held back the ones after it, until it passes. Nothing in the project's code changes. The
// user turns a step back on by deleting its line once the code passes; the check names those that
// are off each time it passes, and `mise run doctor` lists them.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gameRoot, recordFileOf } from "../hooks/game.ts";
import { readCheckOff } from "./rules.ts";

export const REASON = "failing when adopted";
/** Steps no one can turn off: another step works on what they make, so passing without them would check stale files. */
export const NEVER_OFF = new Set(["compile"]);
const MOST_ROUNDS = 12;

/** What the check printed for a failed step: from its `✗ <step> (` line to the next step's or the summary, at most `lines` long. */
export function sectionOf(output: string, step: string, lines = 12): string {
	const all = output.split("\n");
	const from = all.findIndex((line) => line.startsWith(`✗ ${step} (`));
	if (from === -1) return "";
	const next = all.findIndex((line, i) => i > from && /^[✗✓] /.test(line));
	// No colors: the output goes into a report.
	const section = all
		.slice(from + 1, next === -1 ? undefined : next)
		.join("\n")
		.replace(/\u001b\[[0-9;]*m/g, "")
		.trim()
		.split("\n");
	return [
		...section.slice(0, lines),
		...(section.length > lines ? [`… ${section.length - lines} more lines: run \`mise run check\``] : []),
	].join("\n");
}

/**
 * The record's text with `steps` turned off in `check.off`, in the file's own indentation. A game from
 * before the record moved keeps it in package.json's `baseplate` block, which is edited the same way.
 */
export function withStepsOff(text: string, steps: string[], reason = REASON): string {
	type Block = { check?: { off?: Record<string, string> } };
	const pkg = JSON.parse(text) as Block & { baseplate?: Block };
	const inBlock = typeof pkg.baseplate === "object" && pkg.baseplate !== null;
	const record: Block = (inBlock ? pkg.baseplate : pkg) ?? {};
	const off = { ...record.check?.off };
	for (const step of steps) off[step] ??= reason;
	if (inBlock) pkg.baseplate = { ...record, check: { ...record.check, off } };
	else pkg.check = { ...record.check, off };
	// In the file's own style: its indentation (none on one line), line endings and final newline.
	const eol = text.includes("\r\n") ? "\r\n" : "\n";
	const body = text.replace(/\s+$/, "");
	const indent = body.includes("\n") ? (/^([ \t]+)"/m.exec(body)?.[1] ?? "\t") : undefined;
	return `${JSON.stringify(pkg, undefined, indent).replaceAll("\n", eol)}${text === body ? "" : eol}`;
}

if (import.meta.main) {
	const root = gameRoot();
	const recordFile = path.join(root, recordFileOf(root));
	const turnedOff: string[] = [];
	let stuck: { step: string; output: string }[] = [];
	let passed = false;
	let last = "";
	for (let round = 0; round < MOST_ROUNDS && !passed; round++) {
		const report = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-baseline-")), "failed.json");
		const result = spawnSync(
			"node",
			[".baseplate/tooling/scripts/check.ts", "--ci", "--quiet", "--baseline", "--failed", report],
			{
				cwd: root,
				encoding: "utf8",
			},
		);
		last = `${result.stdout}${result.stderr}`.trim();
		if (!fs.existsSync(report)) {
			// The check stopped before its steps (the packages, the generated files): nothing to record.
			console.error(`The check couldn't run, so nothing was turned off:\n${last}`);
			process.exit(1);
		}
		const { failed } = JSON.parse(fs.readFileSync(report, "utf8")) as { failed: string[] };
		fs.rmSync(path.dirname(report), { recursive: true, force: true });
		passed = failed.length === 0 && result.status === 0;
		const fresh = failed.filter((step) => !(step in readCheckOff(root)) && !NEVER_OFF.has(step));
		if (passed) break;
		stuck = failed.filter((step) => NEVER_OFF.has(step)).map((step) => ({ step, output: sectionOf(last, step) }));
		if (fresh.length === 0 && stuck.length > 0) break;
		if (fresh.length === 0) {
			console.error(`The check still fails, on something that isn't a step:\n${last}`);
			process.exit(1);
		}
		fs.writeFileSync(recordFile, withStepsOff(fs.readFileSync(recordFile, "utf8"), fresh));
		turnedOff.push(...fresh);
	}
	if (!passed && stuck.length === 0) {
		console.error(`The check still fails after turning off ${turnedOff.join(", ")}:\n${last}`);
		process.exit(1);
	}
	// A step that can't be turned off and fails stays failing: the check says so until the project's code passes it.
	console.log(
		JSON.stringify({
			off: Object.keys(readCheckOff(root)),
			turnedOff,
			...(passed || stuck.length === 0 ? {} : { failing: stuck }),
		}),
	);
}

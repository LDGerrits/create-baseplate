import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import { gameRoot, RECORD_FILE } from "../lib/game.ts";
import { type Known, readCheckKnown, readCheckOff } from "../lib/rules.ts";

const REASON = "failing when adopted";
/** Steps no one can turn off: another step works on what they make, so passing without them would check stale files. */
export const NEVER_OFF = new Set(["compile"]);
const MOST_ROUNDS = 12;

/** A failed step's output for the report: without colors, at most `lines` long. */
export function excerpt(output: string, lines = 12): string {
	const all = stripVTControlCharacters(output).trim().split("\n");
	return [
		...all.slice(0, lines),
		...(all.length > lines ? [`… ${all.length - lines} more lines: run \`mise run check\``] : []),
	].join("\n");
}

interface CheckRecord {
	check?: { off?: Record<string, string>; known?: Known };
}

/** The record's text after `change`, in the file's own indentation. */
function edited(text: string, change: (record: CheckRecord) => void): string {
	const record = JSON.parse(text) as CheckRecord;
	change(record);
	const eol = text.includes("\r\n") ? "\r\n" : "\n";
	const body = text.replace(/\s+$/, "");
	const indent = body.includes("\n") ? (/^([ \t]+)"/m.exec(body)?.[1] ?? "\t") : undefined;
	return `${JSON.stringify(record, undefined, indent).replaceAll("\n", eol)}${text === body ? "" : eol}`;
}

/** The record's text with `steps` turned off in `check.off`. */
export function withStepsOff(text: string, steps: string[], reason = REASON): string {
	return edited(text, (record) => {
		const off = { ...record.check?.off };
		for (const step of steps) off[step] ??= reason;
		record.check = { ...record.check, off };
	});
}

/** The record's text with `files`' problems in `check.known` for `step`, or with none for it. */
export function withKnown(text: string, step: string, files: Record<string, number> | undefined): string {
	return edited(text, (record) => {
		const { [step]: had = {}, ...known } = record.check?.known ?? {};
		if (files !== undefined) {
			const names = [...new Set([...Object.keys(had), ...Object.keys(files)])].sort();
			known[step] = Object.fromEntries(names.map((file) => [file, Math.max(had[file] ?? 0, files[file] ?? 0)]));
		}
		record.check = { ...record.check, known };
	});
}

export interface Failed {
	name: string;
	output: string;
	/** Its problems counted by file, when all of them could be. */
	files?: Record<string, number>;
}

/**
 * What to do with each failed step: record its problems by file, turn it off whole, or leave it
 * failing, as for what an earlier run's record doesn't cover, which is new work.
 */
export function sortFailed(failed: Failed[], known: Known, recordedNow: ReadonlySet<string>) {
	const stuck = failed.filter(({ name }) => NEVER_OFF.has(name) || (name in known && !recordedNow.has(name)));
	const rest = failed.filter((step) => !stuck.includes(step));
	return {
		count: rest.filter((step) => step.files !== undefined),
		turnOff: rest.filter((step) => step.files === undefined),
		stuck,
	};
}

if (import.meta.main) {
	const root = gameRoot();
	const recordFile = path.join(root, RECORD_FILE);
	const turnedOff: string[] = [];
	const recordedNow = new Set<string>();
	let stuck: Failed[] = [];
	let late: string[] = [];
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
			console.error(`The check couldn't run, so nothing was recorded:\n${last}`);
			process.exit(1);
		}
		const { failed, unfinished } = JSON.parse(fs.readFileSync(report, "utf8")) as {
			failed: Failed[];
			unfinished: Failed[];
		};
		fs.rmSync(path.dirname(report), { recursive: true, force: true });
		passed = failed.length === 0 && result.status === 0;
		if (passed) break;
		const sorted = sortFailed(failed, readCheckKnown(root), recordedNow);
		stuck = sorted.stuck;
		// A step that ran out of time may pass, so it isn't turned off.
		late = unfinished.map(({ name }) => name);
		if (sorted.count.length + sorted.turnOff.length === 0) {
			if (stuck.length + late.length > 0) break;
			console.error(`The check still fails, on something that isn't a step:\n${last}`);
			process.exit(1);
		}
		let record = fs.readFileSync(recordFile, "utf8");
		for (const { name, files } of sorted.count) {
			record = withKnown(record, name, files);
			recordedNow.add(name);
		}
		const off = sorted.turnOff.map(({ name }) => name);
		for (const name of off) if (recordedNow.delete(name)) record = withKnown(record, name, undefined);
		if (off.length > 0) record = withStepsOff(record, off);
		turnedOff.push(...off);
		fs.writeFileSync(recordFile, record);
	}
	if (!passed && stuck.length + late.length === 0) {
		console.error(`The check still fails after ${MOST_ROUNDS} rounds:\n${last}`);
		process.exit(1);
	}
	console.log(
		JSON.stringify({
			off: Object.keys(readCheckOff(root)),
			turnedOff,
			known: readCheckKnown(root),
			...(passed || late.length === 0 ? {} : { unfinished: late }),
			...(passed || stuck.length === 0
				? {}
				: { failing: stuck.map(({ name, output }) => ({ step: name, output: excerpt(output) })) }),
		}),
	);
}

// The check's rules come in three tiers. Safety rules always run: client code reaching the server,
// tests named so they never run or left focused, packages loaded twice, a place that doesn't build.
// Stack rules run for a game that uses the stack they are about (Remo or Flamework's networking for
// remotes taken without validators; ProfileStore or Lapis for player data saved by hand), and for a
// starter game. Convention rules, below, are how the starter lays out and covers a game: they run for a
// starter game and, for another project, only when .baseplate/project.json turns one on,
// `"rules": { "naming": true }`. A starter game turns one off the same way
// (`"naming": false`), or on (`"specs": true`) one that is off until it does, and the check says
// which of the ones on by default are off each time it passes. Agents follow the rules left on and
// never turn one off themselves (the guard hook stops them); that is the user's call.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { gameRoot, isStarter, RECORD_FILE, recordIn, type Stack } from "./game.ts";

export const RULES = {
	naming: "file and folder names follow the template's case",
	startByName: "services and controllers are named and placed so the entry scripts start them",
	specs: "every service has a spec beside it",
	stories: "every UI component has a story beside it",
	e2e: "every feature whose clients send remotes has an end-to-end test",
} as const;

export type Rule = keyof typeof RULES;

export const OFF_BY_DEFAULT: readonly Rule[] = ["specs", "stories", "e2e"];

export const ALL_RULES = Object.keys(RULES) as Rule[];

const isRule = (name: string): name is Rule => Object.hasOwn(RULES, name);

export const STACK_RULES = {
	remotes: ["remo", "flamework-networking"],
	dataStore: ["profilestore", "lapis"],
} as const satisfies Record<string, readonly Stack[]>;

export const stackRuleOn = (rule: keyof typeof STACK_RULES, game: { starter: boolean; stack: readonly Stack[] }) =>
	game.starter || STACK_RULES[rule].some((library) => game.stack.includes(library));

/** The text of the game's record, `.baseplate/project.json`, or "" when there is none. */
export function recordText(root: string = gameRoot()): string {
	try {
		return fs.readFileSync(path.join(root, RECORD_FILE), "utf8");
	} catch {
		return "";
	}
}

/**
 * The rules a record's text turns off, and the names in it that aren't rules. Besides what it turns
 * off, a game that isn't a starter has every convention rule off, until it turns one on. Text that
 * isn't JSON reads as the template's own, the defaults.
 */
export function rulesIn(text: string): { off: Set<Rule>; unknown: string[]; starter: boolean } {
	const record = recordIn(text) as { rules?: unknown } | undefined;
	const starter = isStarter(record);
	const off = new Set<Rule>(starter ? OFF_BY_DEFAULT : ALL_RULES);
	const unknown: string[] = [];
	const rules = record?.rules;
	if (typeof rules !== "object" || rules === null) return { off, unknown, starter };
	for (const [name, on] of Object.entries(rules)) {
		if (!isRule(name)) unknown.push(name);
		else if (on === false) off.add(name);
		else if (on === true) off.delete(name);
	}
	return { off, unknown, starter };
}

export function readRules(root: string = gameRoot()): { off: Set<Rule>; unknown: string[]; starter: boolean } {
	return rulesIn(recordText(root));
}

/** `errors` under `rule`: none when the game turns it off, else each naming how to turn it off. */
export function underRule(rule: Rule, off: ReadonlySet<Rule>, errors: string[]): string[] {
	if (off.has(rule)) return [];
	return errors.map(
		(error) =>
			`${error} (Rule \`${rule}\`: ${RULES[rule]}. The user can turn it off in .baseplate/project.json's rules.)`,
	);
}

export const unknownRuleErrors = (unknown: string[]) =>
	unknown.map((name) => `${RECORD_FILE}: rules has no rule "${name}". The rules: ${Object.keys(RULES).join(", ")}.`);

/**
 * The rules that are on in the record text `before` and off in `after`: written `false`, a
 * `true` removed from a rule that is off by default, or the game made no starter (its `start`
 * removed or renamed). It judges whole files, so the guard applies an edit first.
 */
export function rulesTurnedOff(before: string, after: string): Rule[] {
	const had = rulesIn(before).off;
	return [...rulesIn(after).off].filter((rule) => !had.has(rule));
}

/**
 * The check's steps a project turns off, `"check": { "off": { "analyze": "failing when adopted" } }`
 * in the record: each step by name, with why. `create-baseplate adopt` records the steps that fail on
 * the project's code as it was; the user turns one back on by deleting its line once the code passes.
 * The check names them each time it passes, so none is forgotten.
 */
export function checkOffIn(text: string): Record<string, string> {
	const off = (recordIn(text) as { check?: { off?: unknown } } | undefined)?.check?.off;
	if (typeof off !== "object" || off === null || Array.isArray(off)) return {};
	return Object.fromEntries(
		Object.entries(off).map(([step, why]) => [step, typeof why === "string" && why !== "" ? why : "turned off"]),
	);
}

export function readCheckOff(root: string = gameRoot()): Record<string, string> {
	return checkOffIn(recordText(root));
}

export function checkOffAdded(before: string, after: string): string[] {
	const had = checkOffIn(before);
	return Object.keys(checkOffIn(after)).filter((step) => !(step in had));
}

/** For each step, the problems each file may have: `"check": { "known": { "selene": { "src/a.luau": 2 } } }`. */
export type Known = Record<string, Record<string, number>>;

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The problems a project had when Baseplate was added, which the check lets through while the step
 * stays on: a file may have as many as recorded, counted rather than matched since lines move.
 */
export function checkKnownIn(text: string): Known {
	const known = (recordIn(text) as { check?: { known?: unknown } } | undefined)?.check?.known;
	if (!isObject(known)) return {};
	return Object.fromEntries(
		Object.entries(known).flatMap(([step, files]) => {
			const counted = isObject(files)
				? Object.entries(files).filter(
						(entry): entry is [string, number] => Number.isInteger(entry[1]) && (entry[1] as number) > 0,
					)
				: [];
			return counted.length === 0 ? [] : [[step, Object.fromEntries(counted)]];
		}),
	);
}

export function readCheckKnown(root: string = gameRoot()): Known {
	return checkKnownIn(recordText(root));
}

/** The entries `after` lets more through for than `before` does, as `step["file"]`. */
export function checkKnownRaised(before: string, after: string): string[] {
	const had = checkKnownIn(before);
	return Object.entries(checkKnownIn(after)).flatMap(([step, files]) =>
		Object.entries(files).flatMap(([file, count]) =>
			count > (had[step]?.[file] ?? 0) ? [`${step}[${JSON.stringify(file)}]`] : [],
		),
	);
}

export function knownSummary(known: Known): string {
	return Object.entries(known)
		.map(([step, files]) => {
			const counts = Object.values(files);
			const total = counts.reduce((sum, count) => sum + count, 0);
			return `${step} (${total} in ${counts.length} file${counts.length === 1 ? "" : "s"})`;
		})
		.join(", ");
}

/**
 * What the record turns off (`check.off` steps, `check.known` problems, `rules`) that the version the user
 * committed doesn't: HEAD's, or the index's while a commit is in progress (git sets GIT_INDEX_FILE for its
 * hooks), so the user's own commit of the change passes. Turning one off is the user's call, and this is
 * where it is judged, whatever wrote the file: the guard's edit checks are only the early warning. With no
 * git, no commit, or no record in the committed files yet (the first commit of an adopted project is the
 * one that records its baseline) nothing is compared, and `note` says why.
 */
export function turnedOffSinceCommit(
	root: string,
	env: NodeJS.ProcessEnv = process.env,
): { added: string[]; note?: string } {
	const from = env.GIT_INDEX_FILE === undefined ? "HEAD" : "";
	const inherited = Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_"));
	const set = Object.entries(env).filter(([name]) => name.startsWith("GIT_"));
	const shown = spawnSync("git", ["show", `${from}:./${RECORD_FILE}`], {
		cwd: root,
		encoding: "utf8",
		maxBuffer: 16 * 1024 * 1024,
		env: Object.fromEntries([...inherited, ...set]),
	});
	if (shown.error !== undefined || shown.status !== 0) {
		return { added: [], note: `${RECORD_FILE} isn't committed yet, so what it turns off isn't compared with a commit` };
	}
	if (recordIn(shown.stdout) === undefined) {
		return { added: [], note: `the committed ${RECORD_FILE} has no record yet, so nothing is compared` };
	}
	const current = recordText(root);
	if (current === "") return { added: [] };
	return {
		added: [
			...checkOffAdded(shown.stdout, current).map((step) => `check.off.${step}`),
			...checkKnownRaised(shown.stdout, current).map((entry) => `check.known.${entry}`),
			...rulesTurnedOff(shown.stdout, current).map((rule) => `rules.${rule}`),
		],
	};
}

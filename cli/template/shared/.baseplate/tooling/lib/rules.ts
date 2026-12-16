// The check's rules come in two tiers. Safety rules always run: client code reaching the server,
// tests named so they never run or left focused, packages loaded twice, a place that doesn't build.
// Stack rules run for a game that uses the stack they are about (Remo or Flamework's networking for
// remotes taken without validators; a data library for player data saved by hand), and for a
// starter game. A project can turn a check step off, or let known problems through, in
// .baseplate/project.json; agents never do that themselves (the guard hook stops them).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { gameRoot, RECORD_FILE, recordIn, type Stack } from "./game.ts";

export const STACK_RULES = {
	remotes: ["remo", "flamework-networking"],
	dataStore: ["profilestore", "lapis"],
} as const satisfies Record<string, readonly Stack[]>;

export const stackRuleOn = (rule: keyof typeof STACK_RULES, game: { starter: boolean; stack: readonly Stack[] }) =>
	game.starter || STACK_RULES[rule].some((library) => game.stack.includes(library));

const DATA_LIBRARIES: Record<(typeof STACK_RULES.dataStore)[number], string> = {
	profilestore: "ProfileStore",
	lapis: "Lapis",
};

/** The data library the dataStore rule sends player data through: the game's own, by name. */
export function dataLibraryOf(stack: readonly Stack[]): string {
	const names = STACK_RULES.dataStore.filter((library) => stack.includes(library)).map((l) => DATA_LIBRARIES[l]);
	return names.length === 0 ? "a data library" : `the game's data library (${names.join(" or ")})`;
}

/** The text of the game's record, `.baseplate/project.json`, or "" when there is none. */
export function recordText(root: string = gameRoot()): string {
	try {
		return fs.readFileSync(path.join(root, RECORD_FILE), "utf8");
	} catch {
		return "";
	}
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
 * What the record turns off (`check.off` steps, `check.known` problems) that the version the user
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
		],
	};
}

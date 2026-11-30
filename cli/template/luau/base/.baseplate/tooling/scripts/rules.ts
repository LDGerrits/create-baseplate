// The check's rules come in three tiers. Safety rules always run: client code reaching the server,
// tests named so they never run or left focused, packages loaded twice, a place that doesn't build.
// Stack rules run for a game that uses the stack they are about (Remo or Flamework's networking for
// remotes taken without validators; ProfileStore or Lapis for player data saved by hand), and for a
// starter game. Convention rules, below, are how the starter lays out and covers a game: they run for a
// starter game and, for another project, only when its package.json turns one on,
// `"baseplate": { "rules": { "layers": true } }`. A starter game turns one off the same way
// (`"naming": false`), or on (`"specs": true`) one that is off until it does, and the check says
// which are off each time it passes. Agents follow the rules left on and never turn one off
// themselves (the guard hook stops them); that is the user's call.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { isStarter, type Stack } from "../hooks/game.ts";

export const RULES = {
	layers: "code sits in the four layers (app, features, game, platform), and each requires only those below it",
	naming: "file and folder names follow the template's case",
	startByName: "services and controllers are named and placed so the entry scripts start them",
	specs: "every service has a spec beside it",
	stories: "every UI component has a story beside it",
	e2e: "every feature whose clients send remotes has an end-to-end test",
} as const;

export type Rule = keyof typeof RULES;

/** The rules a starter game has off until package.json turns them on: what it covers with tests and stories. */
export const OFF_BY_DEFAULT: readonly Rule[] = ["specs", "stories", "e2e"];

export const ALL_RULES = Object.keys(RULES) as Rule[];

const isRule = (name: string): name is Rule => Object.hasOwn(RULES, name);

/** The stack rules: each runs when the game uses one of its libraries, and in a starter game. */
export const STACK_RULES = {
	remotes: ["remo", "flamework-networking"],
	dataStore: ["profilestore", "lapis"],
} as const satisfies Record<string, readonly Stack[]>;

export const stackRuleOn = (rule: keyof typeof STACK_RULES, game: { starter: boolean; stack: readonly Stack[] }) =>
	game.starter || STACK_RULES[rule].some((library) => game.stack.includes(library));

/**
 * The rules a package.json text turns off, and the names in it that aren't rules. Besides what it
 * turns off, a game that isn't a starter has every convention rule off, until it turns one on. Text
 * that isn't JSON reads as the template's own, the defaults.
 */
export function rulesIn(text: string): { off: Set<Rule>; unknown: string[]; starter: boolean } {
	let baseplate: { rules?: unknown } | undefined;
	try {
		baseplate = (JSON.parse(text) as { baseplate?: { rules?: unknown } }).baseplate;
	} catch {
		return { off: new Set(OFF_BY_DEFAULT), unknown: [], starter: true };
	}
	const starter = isStarter(baseplate);
	const off = new Set<Rule>(starter ? OFF_BY_DEFAULT : ALL_RULES);
	const unknown: string[] = [];
	const rules = baseplate?.rules;
	if (typeof rules !== "object" || rules === null) return { off, unknown, starter };
	for (const [name, on] of Object.entries(rules)) {
		if (!isRule(name)) unknown.push(name);
		else if (on === false) off.add(name);
		else if (on === true) off.delete(name);
	}
	return { off, unknown, starter };
}

export function readRules(packageJson = "package.json"): { off: Set<Rule>; unknown: string[]; starter: boolean } {
	let text = "";
	try {
		text = fs.readFileSync(packageJson, "utf8");
	} catch {}
	return rulesIn(text);
}

/** `errors` under `rule`: none when the game turns it off, else each naming how to turn it off. */
export function underRule(rule: Rule, off: ReadonlySet<Rule>, errors: string[]): string[] {
	if (off.has(rule)) return [];
	return errors.map(
		(error) =>
			`${error} (Rule \`${rule}\`: ${RULES[rule]}. The user can turn it off in package.json's baseplate.rules.)`,
	);
}

/** An error for each name in baseplate.rules that isn't a rule, so a typo doesn't pass silently. */
export const unknownRuleErrors = (unknown: string[]) =>
	unknown.map(
		(name) => `package.json: baseplate.rules has no rule "${name}". The rules: ${Object.keys(RULES).join(", ")}.`,
	);

/**
 * The rules that are on in the package.json text `before` and off in `after`: written `false`, a
 * `true` removed from a rule that is off by default, or the game made no starter (the record of its
 * add-ons removed or renamed). It judges whole files, so the guard applies an edit first.
 */
export function rulesTurnedOff(before: string, after: string): Rule[] {
	const had = rulesIn(before).off;
	return [...rulesIn(after).off].filter((rule) => !had.has(rule));
}

/**
 * The check's steps a project turns off, `"baseplate": { "check": { "off": { "analyze": "failing when
 * adopted" } } }`: each step by name, with why. `create-baseplate adopt` records the steps that fail on
 * the project's code as it was; the user turns one back on by deleting its line once the code passes.
 * The check names them each time it passes, so none is forgotten.
 */
export function checkOffIn(text: string): Record<string, string> {
	try {
		const off = (JSON.parse(text) as { baseplate?: { check?: { off?: unknown } } }).baseplate?.check?.off;
		if (typeof off !== "object" || off === null || Array.isArray(off)) return {};
		return Object.fromEntries(
			Object.entries(off).map(([step, why]) => [step, typeof why === "string" && why !== "" ? why : "turned off"]),
		);
	} catch {
		return {};
	}
}

export function readCheckOff(packageJson = "package.json"): Record<string, string> {
	try {
		return checkOffIn(fs.readFileSync(packageJson, "utf8"));
	} catch {
		return {};
	}
}

/** The steps the package.json text `after` turns off that `before` did not: turning one back on is fine, turning one off is the user's call. */
export function checkOffAdded(before: string, after: string): string[] {
	const had = checkOffIn(before);
	return Object.keys(checkOffIn(after)).filter((step) => !(step in had));
}

/**
 * What package.json turns off (`baseplate.check.off` steps, `baseplate.rules`) that the version the user
 * committed doesn't: HEAD's, or the index's while a commit is in progress (git sets GIT_INDEX_FILE for its
 * hooks), so the user's own commit of the change passes. Turning one off is the user's call, and this is
 * where it is judged, whatever wrote the file: the guard's edit checks are only the early warning. With no
 * git, no commit, or no Baseplate record in the committed file yet (the first commit of an adopted project
 * is the one that records its baseline) nothing is compared, and `note` says why.
 */
export function turnedOffSinceCommit(
	root: string,
	env: NodeJS.ProcessEnv = process.env,
): { added: string[]; note?: string } {
	const from = env.GIT_INDEX_FILE === undefined ? "HEAD" : "";
	const shown = spawnSync("git", ["show", `${from}:./package.json`], {
		cwd: root,
		encoding: "utf8",
		maxBuffer: 16 * 1024 * 1024,
	});
	if (shown.error !== undefined || shown.status !== 0) {
		return { added: [], note: "package.json isn't committed yet, so what it turns off isn't compared with a commit" };
	}
	let committed: { baseplate?: unknown };
	try {
		committed = JSON.parse(shown.stdout) as { baseplate?: unknown };
	} catch {
		return { added: [], note: "the committed package.json isn't JSON" };
	}
	if (committed.baseplate === undefined) {
		return { added: [], note: "the committed package.json has no baseplate record yet, so nothing is compared" };
	}
	let current = "";
	try {
		current = fs.readFileSync(path.join(root, "package.json"), "utf8");
	} catch {
		return { added: [] };
	}
	return {
		added: [
			...checkOffAdded(shown.stdout, current).map((step) => `check.off.${step}`),
			...rulesTurnedOff(shown.stdout, current).map((rule) => `rules.${rule}`),
		],
	};
}

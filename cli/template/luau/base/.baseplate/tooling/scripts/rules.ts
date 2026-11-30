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
import fs from "node:fs";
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

const ALL_RULES = Object.keys(RULES) as Rule[];

const isRule = (name: string): name is Rule => Object.hasOwn(RULES, name);

/** The stack rules: each runs when the game uses one of its libraries, and in a starter game. */
export const STACK_RULES = {
	remotes: ["remo", "flamework-networking"],
	dataStore: ["profilestore", "lapis"],
} as const satisfies Record<string, readonly Stack[]>;

export const stackRuleOn = (rule: keyof typeof STACK_RULES, game: { starter: boolean; stack: readonly Stack[] }) =>
	game.starter || STACK_RULES[rule].some((library) => game.stack.includes(library));

/**
 * The rules package.json turns off, and the names in it that aren't rules. Besides what it turns
 * off, a game that isn't a starter has every convention rule off, until it turns one on.
 */
export function readRules(packageJson = "package.json"): { off: Set<Rule>; unknown: string[]; starter: boolean } {
	let baseplate: { rules?: unknown } | undefined;
	try {
		baseplate = (JSON.parse(fs.readFileSync(packageJson, "utf8")) as { baseplate?: { rules?: unknown } }).baseplate;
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
 * The rules an edit to package.json turns off that `before` had on, by writing `false`, by removing
 * the `true` that turned on a rule that is off by default, or by making the game no starter (removing
 * the record of its add-ons): what an agent mustn't do alone.
 */
export function rulesTurnedOff(before: string, after: string): Rule[] {
	const offIn = (text: string) => {
		const starter = !/"baseplate"/.test(text) || /"addOns"\s*:\s*\{|"start"\s*:\s*"starter"/.test(text);
		const off = new Set<Rule>(starter ? OFF_BY_DEFAULT : ALL_RULES);
		for (const [, name = "", on] of text.matchAll(/"(\w+)"\s*:\s*(true|false)/g)) {
			if (isRule(name)) on === "false" ? off.add(name) : off.delete(name);
		}
		return off;
	};
	const had = offIn(before);
	return [...offIn(after)].filter((rule) => !had.has(rule));
}

// The check's convention rules: how this template lays out and covers a game, as opposed to its
// safety rules (client code reaching the server, unguarded remotes, saving by hand), which always
// run. A game turns one off in package.json, `"baseplate": { "rules": { "naming": false } }`, or on
// (`"specs": true`) one that is off until it does, and the check says which are off each time it passes. Agents follow the rules left on and never turn
// one off themselves (the guard hook stops them); that is the user's call.
import fs from "node:fs";

export const RULES = {
	layers: "code sits in the four layers (app, features, game, platform), and each requires only those below it",
	naming: "file and folder names follow the template's case",
	startByName: "services and controllers are named and placed so the entry scripts start them",
	specs: "every service has a spec beside it",
	stories: "every UI component has a story beside it",
	e2e: "every feature whose clients send remotes has an end-to-end test",
} as const;

export type Rule = keyof typeof RULES;

/** The rules a game has off until package.json turns them on: what it covers with tests and stories. */
export const OFF_BY_DEFAULT: readonly Rule[] = ["specs", "stories", "e2e"];

const isRule = (name: string): name is Rule => Object.hasOwn(RULES, name);

/** The rules package.json turns off, and the names in it that aren't rules. */
export function readRules(packageJson = "package.json"): { off: Set<Rule>; unknown: string[] } {
	let rules: unknown;
	try {
		rules = (JSON.parse(fs.readFileSync(packageJson, "utf8")) as { baseplate?: { rules?: unknown } }).baseplate?.rules;
	} catch {
		return { off: new Set(OFF_BY_DEFAULT), unknown: [] };
	}
	const off = new Set<Rule>(OFF_BY_DEFAULT);
	const unknown: string[] = [];
	if (typeof rules !== "object" || rules === null) return { off, unknown };
	for (const [name, on] of Object.entries(rules)) {
		if (!isRule(name)) unknown.push(name);
		else if (on === false) off.add(name);
		else if (on === true) off.delete(name);
	}
	return { off, unknown };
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
 * The rules an edit to package.json turns off that `before` had on, by writing `false` or by
 * removing the `true` that turned on a rule that is off by default: what an agent mustn't do alone.
 */
export function rulesTurnedOff(before: string, after: string): Rule[] {
	const offIn = (text: string) => {
		const off = new Set<Rule>(OFF_BY_DEFAULT);
		for (const [, name = "", on] of text.matchAll(/"(\w+)"\s*:\s*(true|false)/g)) {
			if (isRule(name)) on === "false" ? off.add(name) : off.delete(name);
		}
		return off;
	};
	const had = offIn(before);
	return [...offIn(after)].filter((rule) => !had.has(rule));
}

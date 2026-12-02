import { type Language, languageName, languages } from "./language.ts";
import { manifestOf } from "./manifest.ts";

export interface AddOn {
	/** The flag and the key in results, such as "state". */
	readonly name: string;
	/** What the flag's value is called in --help, such as "library". */
	readonly valueName: string;
	/** Asked as yes or no where there is one choice besides none, as for Asphalt. */
	readonly question: string;
	readonly choices: readonly { readonly value: string; readonly label: string }[];
	/**
	 * The choice taken when none is given. Where it can't go with the other answers, as Reflex can't
	 * with Vide, the first choice that can is taken instead (see defaultFor).
	 */
	readonly defaultValue: string;
	/** Where `managed` is answered, the default for that answer instead, as Asphalt's is for "partial". */
	readonly defaultByManaged?: Partial<Record<Managed, string>>;
	readonly allowNone: boolean;
	/** "shape" (places, what Rojo manages) is asked first; the stack only when the person customizes it. */
	readonly group: "shape" | "stack";
	/** What the question picks, for the summary of the recommended stack, such as "player data". */
	readonly topic: string;
	/** A condition on the default, added to the question's --help line. */
	readonly note?: string;
	/** Said in the prompt when the earlier answers leave this question one choice, which is taken without asking. */
	readonly onlyFit?: string;
}

export const NONE = "none";

const layout: AddOn = {
	name: "layout",
	valueName: "layout",
	question: "How should the code's folders be laid out?",
	choices: [
		{ value: "rojo", label: "By side, in Rojo's standard folders: src/server, src/client, src/shared" },
		{ value: "rogen", label: "By feature, with Rogen: features/<feature>/server, client, shared" },
	],
	defaultValue: "rojo",
	allowNone: false,
	group: "shape",
	topic: "how the code's folders are laid out, by side in Rojo's standard folders or by feature with Rogen",
	note: "with --places multi, rogen is taken",
	onlyFit: "Several places are laid out by feature, with Rogen, so the code's folders follow.",
};

const places: AddOn = {
	name: "places",
	valueName: "layout",
	question: "Will your game have one place, or several?",
	choices: [
		{ value: "single", label: "One place" },
		{ value: "multi", label: "Several places" },
	],
	defaultValue: "single",
	allowNone: false,
	group: "shape",
	topic: "one place or several",
};

const managed: AddOn = {
	name: "managed",
	valueName: "mode",
	question: "Should the map live in files in git, or stay in Studio?",
	choices: [
		{ value: "partial", label: "In Studio (works with Team Create)" },
		{ value: "full", label: "In files in git" },
	],
	// Roblox recommends partial management for most teams: fully managed places can't use Team Create.
	defaultValue: "partial",
	allowNone: false,
	group: "shape",
	topic: "where the map lives, in files in git (full) or in Studio (partial)",
};

const assets: AddOn = {
	name: "assets",
	topic: "asset uploads",
	valueName: "tool",
	question: "Would you like to use Asphalt to upload images and sounds?",
	choices: [{ value: "asphalt", label: "Asphalt" }],
	// Asphalt uploads what the files reference; with the map in Studio, assets go in from Studio.
	defaultValue: NONE,
	defaultByManaged: { full: "asphalt" },
	allowNone: true,
	group: "stack",
};

/** Each language's questions, in the order they're asked and applied: the UI first. */
export const addOnsByLanguage: Record<Language, readonly AddOn[]> = {
	typescript: [
		{
			name: "ui",
			topic: "UI",
			valueName: "library",
			question: "Which UI library would you like to use?",
			choices: [
				{ value: "react", label: "React" },
				{ value: "vide", label: "Vide" },
			],
			defaultValue: "react",
			allowNone: false,
			group: "stack",
		},
		places,
		layout,
		managed,
		{
			name: "state",
			topic: "client state",
			valueName: "library",
			question: "Which library would you like for client state?",
			choices: [
				{ value: "reflex", label: "Reflex" },
				{ value: "charm", label: "Charm" },
			],
			defaultValue: "reflex",
			allowNone: true,
			group: "stack",
		},
		{
			name: "data",
			topic: "player data",
			valueName: "library",
			question: "Which library would you like to save player data with?",
			choices: [
				{ value: "lapis", label: "Lapis" },
				{ value: "profilestore", label: "ProfileStore" },
			],
			defaultValue: "lapis",
			allowNone: true,
			group: "stack",
		},
		{
			name: "components",
			topic: "components",
			valueName: "library",
			question: "Which library would you like for components?",
			choices: [
				{ value: "flamework", label: "Flamework Components" },
				{ value: "jecs", label: "Jecs" },
			],
			// The starter's tagged behaviour is a plain service, so a library for it is a choice, not a default.
			defaultValue: NONE,
			allowNone: true,
			group: "stack",
		},
		assets,
	],
	luau: [
		{
			name: "ui",
			topic: "UI",
			valueName: "library",
			question: "Which UI library would you like to use?",
			choices: [
				{ value: "vide", label: "Vide" },
				{ value: "react", label: "React" },
			],
			defaultValue: "vide",
			allowNone: false,
			group: "stack",
		},
		places,
		layout,
		managed,
		{
			name: "state",
			topic: "client state",
			valueName: "library",
			question: "Which library would you like for client state?",
			choices: [
				{ value: "charm", label: "Charm" },
				{ value: "reflex", label: "Reflex" },
			],
			defaultValue: "charm",
			allowNone: true,
			group: "stack",
		},
		{
			name: "data",
			topic: "player data",
			valueName: "library",
			question: "Which library would you like to save player data with?",
			choices: [
				{ value: "profilestore", label: "ProfileStore" },
				{ value: "lapis", label: "Lapis" },
			],
			defaultValue: "profilestore",
			allowNone: true,
			group: "stack",
		},
		{
			name: "components",
			topic: "components",
			valueName: "library",
			question: "Which library would you like for components?",
			choices: [
				{ value: "observers", label: "Observers" },
				{ value: "jecs", label: "Jecs" },
			],
			defaultValue: "observers",
			allowNone: true,
			group: "stack",
		},
		assets,
	],
};

/** Every question of any language, once by name, the way the flags list them. */
export const allAddOns: readonly AddOn[] = [
	...new Map(
		Object.values(addOnsByLanguage)
			.flat()
			.map((addOn) => [addOn.name, addOn]),
	).values(),
];

/** The answers to a language's questions, by question name. */
export type AddOnChoices = Record<string, string>;

/** The values a question accepts, with "none" where it has one. */
export const valuesOf = (addOn: AddOn) => [
	...addOn.choices.map((choice) => choice.value),
	...(addOn.allowNone ? [NONE] : []),
];

/** Whether Rojo manages the whole place, world included, or only the code (the managed question). */
export type Managed = "full" | "partial";

export const managedOf = (chosen: Partial<AddOnChoices>): Managed =>
	chosen.managed === "partial" ? "partial" : "full";

export const isMultiPlace = (chosen: AddOnChoices) => chosen.places === "multi";

/** Whether the starter's code is in Rojo's standard folders (`src/server`, `src/client`, `src/shared`) rather than Rogen's feature folders. */
export const isRojoLayout = (chosen: AddOnChoices) => chosen.layout === "rojo";

/**
 * A flag's --help line: what it picks, then each language's values with its default marked, as
 * "player data: profilestore (default), lapis, none" or, where the languages differ, one per language.
 */
export function flagHelp(name: string): string {
	const asked = languages.flatMap((language) => {
		const addOn = addOnsByLanguage[language.value].find((candidate) => candidate.name === name);
		return addOn === undefined ? [] : [{ language, addOn }];
	});
	const listed = ({ addOn }: (typeof asked)[number]) =>
		valuesOf(addOn)
			.map((value) => {
				const by = Object.entries(addOn.defaultByManaged ?? {}).filter(([, choice]) => choice === value);
				if (value !== addOn.defaultValue) {
					return by.length === 0
						? value
						: `${value} (default with ${by.map(([mode]) => `--managed ${mode}`).join(", ")})`;
				}
				return `${value} (default)`;
			})
			.join(", ");
	const lists = asked.map(listed);
	const body = lists.every((list) => list === lists[0])
		? (lists[0] ?? "")
		: asked.map((entry, i) => `${entry.language.label}: ${lists[i]}`).join("; ");
	const note = asked[0]?.addOn.note;
	return `${asked[0]?.addOn.topic ?? name}: ${body}${note === undefined ? "" : ` (${note})`}`;
}

/** Every value a flag accepts in any language. */
export const flagValuesOf = (name: string) => [
	...new Set(
		Object.values(addOnsByLanguage)
			.flat()
			.filter((addOn) => addOn.name === name)
			.flatMap(valuesOf),
	),
];

/**
 * The choice `addOn` takes when none is given, with `chosen` the other answers: its default (for
 * the managed answer, where it has one), or, where that can't go with them (Reflex with Vide), its
 * first choice that can, else none.
 */
export function defaultFor(language: Language, addOn: AddOn, chosen: Partial<AddOnChoices>): string {
	const fits = (value: string) =>
		findConflict(language, { ...chosen, [addOn.name]: value } as AddOnChoices) === undefined;
	const preferred = addOn.defaultByManaged?.[managedOf(chosen)] ?? addOn.defaultValue;
	if (fits(preferred)) return preferred;
	return addOn.choices.map((choice) => choice.value).find(fits) ?? (addOn.allowNone ? NONE : addOn.defaultValue);
}

/** A language's answers: `given` where set, each question's default otherwise, in question order. */
export function choicesFor(language: Language, given: Partial<AddOnChoices>): AddOnChoices {
	const chosen: AddOnChoices = {};
	for (const addOn of addOnsByLanguage[language]) {
		const known = Object.fromEntries(
			Object.entries({ ...given, ...chosen }).filter(([, value]) => value !== undefined),
		);
		chosen[addOn.name] = given[addOn.name] ?? defaultFor(language, addOn, known);
	}
	return chosen;
}

/** Why a flag's value doesn't fit the language, such as Flamework Components in a Luau game. */
export function flagProblem(language: Language, given: Partial<AddOnChoices>): string | undefined {
	for (const [name, value] of Object.entries(given)) {
		if (value === undefined) continue;
		const addOn = addOnsByLanguage[language].find((candidate) => candidate.name === name);
		const values = addOn === undefined ? [] : valuesOf(addOn);
		if (values.includes(value)) continue;
		const takes = values.length === 0 ? "has no such question" : `takes ${values.join(", ")}`;
		return `--${name} ${value} isn't a ${languageName(language)} choice: a ${languageName(language)} game ${takes}.`;
	}
	return undefined;
}

/** Why the chosen add-ons can't go together, if they can't. */
export function findConflict(language: Language, chosen: AddOnChoices): string | undefined {
	for (const [name, value] of Object.entries(chosen)) {
		const conflicts = manifestOf(language, name, value)?.conflicts ?? {};
		for (const [other, reasons] of Object.entries(conflicts)) {
			const reason = reasons[chosen[other] ?? ""];
			if (reason !== undefined) return reason;
		}
	}
	return undefined;
}

/**
 * A language's answers from the choices given, each missing one its default, or why they can't
 * make a game: a choice the language doesn't have, or choices that can't go together.
 */
export function settleChoices(
	language: Language,
	given: Partial<AddOnChoices>,
): { choices: AddOnChoices } | { problem: string } {
	const problem = flagProblem(language, given);
	if (problem !== undefined) return { problem };
	const choices = choicesFor(language, given);
	const conflict = findConflict(language, choices);
	return conflict === undefined ? { choices } : { problem: conflict };
}

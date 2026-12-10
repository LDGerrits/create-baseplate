import { type Language, languageName, languages } from "./language.ts";
import { manifestOf } from "./manifest.ts";

export interface AddOn {
	readonly name: string;
	readonly valueName: string;
	readonly question: string;
	readonly choices: readonly { readonly value: string; readonly label: string }[];
	readonly defaultValue: string;
	readonly defaultByManaged?: Partial<Record<Managed, string>>;
	readonly allowNone: boolean;
	readonly group: "shape" | "stack";
	readonly topic: string;
	readonly note?: string;
	readonly onlyFit?: string;
	/** Answered by its flag alone: the prompt takes the default. */
	readonly flagOnly?: boolean;
}

export const NONE = "none";

const layout: AddOn = {
	name: "layout",
	valueName: "layout",
	question: "Would you like to use Rogen, to keep each feature's server and client code in one folder?",
	choices: [
		{ value: "rojo", label: "No, use Rojo's folders: src/server, src/client, src/shared" },
		{ value: "rogen", label: "Yes, use Rogen: src/<feature>/server, client, shared" },
	],
	defaultValue: "rojo",
	allowNone: false,
	group: "shape",
	topic: "the code's folders, Rojo's standard ones or a folder per feature with Rogen",
	note: "with --places multi, rogen is taken",
	onlyFit: "Several places need Rogen, so it is used.",
	flagOnly: true,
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
	question: "Should the map live in files, or stay in Studio?",
	choices: [
		{ value: "full", label: "In files" },
		{ value: "partial", label: "In Studio" },
	],
	defaultValue: "full",
	allowNone: false,
	group: "shape",
	flagOnly: true,
	topic: "where the map lives, in files (full) or in Studio (partial)",
};

const assets: AddOn = {
	name: "assets",
	topic: "asset uploads",
	valueName: "tool",
	question: "Would you like to use Asphalt to upload images and sounds?",
	choices: [{ value: "asphalt", label: "Asphalt" }],
	defaultValue: "asphalt",
	defaultByManaged: { partial: NONE },
	allowNone: true,
	group: "stack",
};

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

export const allAddOns: readonly AddOn[] = [
	...new Map(
		Object.values(addOnsByLanguage)
			.flat()
			.map((addOn) => [addOn.name, addOn]),
	).values(),
];

export type AddOnChoices = Record<string, string>;

export const valuesOf = (addOn: AddOn) => [
	...addOn.choices.map((choice) => choice.value),
	...(addOn.allowNone ? [NONE] : []),
];

export type Managed = "full" | "partial";

export const managedOf = (chosen: Partial<AddOnChoices>): Managed =>
	chosen.managed === "partial" ? "partial" : "full";

export const isMultiPlace = (chosen: AddOnChoices) => chosen.places === "multi";

export const isRojoLayout = (chosen: AddOnChoices) => chosen.layout === "rojo";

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

export const flagValuesOf = (name: string) => [
	...new Set(
		Object.values(addOnsByLanguage)
			.flat()
			.filter((addOn) => addOn.name === name)
			.flatMap(valuesOf),
	),
];

export function defaultFor(language: Language, addOn: AddOn, chosen: Partial<AddOnChoices>): string {
	const fits = (value: string) =>
		findConflict(language, { ...chosen, [addOn.name]: value } as AddOnChoices) === undefined;
	const preferred = addOn.defaultByManaged?.[managedOf(chosen)] ?? addOn.defaultValue;
	if (fits(preferred)) return preferred;
	return addOn.choices.map((choice) => choice.value).find(fits) ?? (addOn.allowNone ? NONE : addOn.defaultValue);
}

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

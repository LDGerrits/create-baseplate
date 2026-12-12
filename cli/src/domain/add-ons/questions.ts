export interface AddOn {
	readonly name: string;
	readonly valueName: string;
	/** Asked at the prompt. An add-on without one takes its default there, or its flag. */
	readonly question?: string;
	readonly choices: readonly { readonly value: string; readonly label: string }[];
	readonly defaultValue: string;
	readonly topic: string;
}

const places: AddOn = {
	name: "places",
	valueName: "layout",
	question: "Will your game have one place, or several?",
	choices: [
		{ value: "single", label: "One place" },
		{ value: "multi", label: "Several places" },
	],
	defaultValue: "single",
	topic: "one place or several",
};

const managed: AddOn = {
	name: "managed",
	valueName: "mode",
	choices: [
		{ value: "full", label: "In files" },
		{ value: "partial", label: "In Studio" },
	],
	defaultValue: "full",
	topic: "where the map lives, in files (full) or in Studio (partial)",
};

/** The game's shape, which both languages ask alike. The libraries are the starter's own, with no flag. */
export const addOns: readonly AddOn[] = [places, managed];

export type AddOnChoices = Record<string, string>;

export const valuesOf = (addOn: AddOn) => addOn.choices.map((choice) => choice.value);

export type Managed = "full" | "partial";

export const managedOf = (chosen: Partial<AddOnChoices>): Managed =>
	chosen.managed === "partial" ? "partial" : "full";

export const isMultiPlace = (chosen: AddOnChoices) => chosen.places === "multi";

export function flagHelp(addOn: AddOn): string {
	const values = valuesOf(addOn).map((value) => (value === addOn.defaultValue ? `${value} (default)` : value));
	return `${addOn.topic}: ${values.join(", ")}`;
}

export function choicesFor(given: Partial<AddOnChoices>): AddOnChoices {
	return Object.fromEntries(addOns.map((addOn) => [addOn.name, given[addOn.name] ?? addOn.defaultValue]));
}

export function flagProblem(given: Partial<AddOnChoices>): string | undefined {
	for (const [name, value] of Object.entries(given)) {
		if (value === undefined) continue;
		const addOn = addOns.find((candidate) => candidate.name === name);
		const values = addOn === undefined ? [] : valuesOf(addOn);
		if (values.includes(value)) continue;
		const takes = values.length === 0 ? "isn't a question" : `takes ${values.join(", ")}`;
		return `--${name} ${value} isn't a choice: --${name} ${takes}.`;
	}
	return undefined;
}

export function settleChoices(given: Partial<AddOnChoices>): { choices: AddOnChoices } | { problem: string } {
	const problem = flagProblem(given);
	return problem === undefined ? { choices: choicesFor(given) } : { problem };
}

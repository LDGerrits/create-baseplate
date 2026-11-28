/** The first question, a fork in the road: each language has its own template and questions. */
export const languages = [
	{
		value: "luau",
		label: "Luau",
		included: "Remo, t, Janitor, Signal, Jest, UI Labs",
	},
	{
		value: "typescript",
		label: "TypeScript",
		included: "Flamework, t, Janitor, Signal, Jest, UI Labs",
	},
] as const;

export type Language = (typeof languages)[number]["value"];

export const DEFAULT_LANGUAGE: Language = "luau";

export const isLanguage = (value: string): value is Language => languages.some((language) => language.value === value);

export const languageName = (language: Language) =>
	languages.find((option) => option.value === language)?.label ?? language;

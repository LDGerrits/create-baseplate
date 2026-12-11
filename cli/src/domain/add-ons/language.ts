export const languages = [
	{
		value: "luau",
		label: "Luau",
	},
	{
		value: "typescript",
		label: "TypeScript",
	},
] as const;

export type Language = (typeof languages)[number]["value"];

export const DEFAULT_LANGUAGE: Language = "luau";

export const isLanguage = (value: string): value is Language => languages.some((language) => language.value === value);

export const languageName = (language: Language) =>
	languages.find((option) => option.value === language)?.label ?? language;

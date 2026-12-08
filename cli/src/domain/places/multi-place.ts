import type { Language } from "../add-ons/language.ts";
import type { AddOnChoices } from "../add-ons/questions.ts";
import { makeMultiPlaceLuau } from "./multi-place-luau.ts";
import { makeMultiPlaceTypeScript } from "./multi-place-typescript.ts";

export function makeMultiPlace(dir: string, name: string, language: Language, choices: AddOnChoices) {
	if (language === "luau") makeMultiPlaceLuau(dir, name, choices);
	else makeMultiPlaceTypeScript(dir, name, choices);
}

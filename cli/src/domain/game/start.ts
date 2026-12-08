import type { AddOnChoices } from "../add-ons/questions.ts";

/**
 * The question after the language: the language's starter game, with its libraries, an example and tests,
 * or an empty Rojo project that has only the agent kit.
 */
export const starts = [
	{ value: "starter", label: "A starter game" },
	{ value: "empty", label: "An empty project" },
] as const;

export type Start = (typeof starts)[number]["value"];

export const DEFAULT_START: Start = "starter";

export const isStart = (value: string): value is Start => starts.some((start) => start.value === value);

/** The answers an empty project already has, which a flag may name. */
const EMPTY_HAS: Record<string, string> = { managed: "partial", places: "single", layout: "rojo" };

/**
 * Why an empty project can't take the add-on flags given, if it can't. It asks no stack questions: it
 * has no libraries to choose, its map stays in Studio and it is one place, which `--managed partial`
 * and `--places single` may say.
 */
export function emptyProblem(given: Partial<AddOnChoices>): string | undefined {
	const names = Object.entries(given)
		.filter(([name, value]) => value !== undefined && EMPTY_HAS[name] !== value)
		.map(([name]) => `--${name}`);
	if (names.length === 0) return undefined;
	if (given.managed === "full") {
		return "--start empty can't keep the map in files (--managed full): an empty project's map stays in Studio. Use --start starter for a map in files.";
	}
	if (given.places === "multi") {
		return "--start empty can't have several places (--places multi): an empty project is one place. Use --start starter for several.";
	}
	return `--start empty takes no add-on flags (${names.join(", ")}): an empty project has no libraries to choose. Leave them out, or use --start starter.`;
}

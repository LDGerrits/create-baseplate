import { DEPRECATED_CLASSES } from "./engine-apis.ts";

const messageFor = (name: string, use: string, silence: string) =>
	`Roblox has deprecated ${name}: ${use === "" ? `https://create.roblox.com/docs/reference/engine/classes/${name}.md says why` : `use ${use}`}. If the game has to keep it, ${silence}.`;

/** What to say of each class Roblox has deprecated; `silence` is how this language allows one. */
export const deprecatedClasses = (silence: string): Map<string, string> =>
	new Map(Object.entries(DEPRECATED_CLASSES).map(([name, use]) => [name, messageFor(name, use, silence)]));

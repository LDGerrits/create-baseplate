import fs from "node:fs";
import path from "node:path";
import type { Language } from "../add-ons/language.ts";
import { runMise } from "./mise.ts";

/** The kit's own packages, which install from the lockfile the template ships. */
const KIT_PACKAGES = ["exec", "--", "pnpm", "install", "--dir", ".baseplate/tooling", "--frozen-lockfile", "--silent"];

const TOOLS: Record<Language, string> = {
	luau: "Node, Rojo, Wally, StyLua, Selene, luau-lsp, ree…",
	typescript: "Node, pnpm, Rojo, Sloptor, ree…",
};

/**
 * Installs the project's pinned tools and packages with mise: `mise lock` when add-ons brought tools
 * (so mise.lock records their checksums too), `mise install` (Node, pnpm, Rojo, Sloptor and the rest),
 * `pnpm install` of the kit's own packages in .baseplate/tooling and, in a roblox-ts game, of the game's (which
 * adds add-ons' packages to the lockfile, even where CI=true would freeze it), then `mise run install`
 * (packages, generated files, hooks). `onStep` hears each step as it starts; a step that fails the way
 * a bad download does runs again.
 * Returns the failing step and its output, if any.
 */
export async function installDependencies(
	dir: string,
	lock: boolean,
	language: Language,
	onStep: (step: string) => void = () => {},
): Promise<string | undefined> {
	const steps: [string, string[]][] = [
		["Trusting the project's mise.toml", ["trust", "--quiet", "."]],
		...(lock ? ([["Locking the tools", ["lock"]]] as [string, string[]][]) : []),
		[`Installing the tools (${TOOLS[language]})`, ["install"]],
		["Installing the kit's packages", KIT_PACKAGES],
		...(fs.existsSync(path.join(dir, "package.json"))
			? ([["Installing the packages", ["exec", "--", "pnpm", "install", "--no-frozen-lockfile", "--silent"]]] as [
					string,
					string[],
				][])
			: []),
		["Generating files and setting up the hooks", ["run", "install"]],
		...(fs.existsSync(path.join(dir, "biome.json"))
			? ([["Formatting", ["exec", "--", "biome", "check", "--write", "--no-errors-on-unmatched", "."]]] as [
					string,
					string[],
				][])
			: []),
	];
	for (const [step, args] of steps) {
		onStep(step);
		const error = await runMise(args, dir);
		if (error !== undefined) return `mise ${args.join(" ")} failed:\n${error}`;
	}
	return undefined;
}

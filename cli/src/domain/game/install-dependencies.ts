import fs from "node:fs";
import path from "node:path";
import type { Language } from "../add-ons/language.ts";
import { runMise } from "./mise.ts";

const KIT_PACKAGES = ["exec", "--", "pnpm", "install", "--dir", ".baseplate/tooling", "--frozen-lockfile", "--silent"];

const TOOLS: Record<Language, string> = {
	luau: "Node, Rojo, Wally, StyLua, Selene, luau-lsp, r-engine…",
	typescript: "Node, pnpm, Rojo, Sloptor, r-engine…",
};

export async function installDependencies(
	dir: string,
	lock: boolean,
	language: Language,
	onStep: (step: string) => void = () => {},
	/** The game is committed, so its files and lockfiles are the user's to change. */
	committed = false,
	/** A project that existed before Baseplate, whose `mise run install` installs its packages with its own package manager. */
	adopted = false,
): Promise<string | undefined> {
	const frozen = committed || fs.existsSync(path.join(dir, "pnpm-lock.yaml"));
	const steps: [string, string[]][] = [
		["Trusting the project's mise.toml", ["trust", "--quiet", "."]],
		...(lock ? ([["Locking the tools", ["lock"]]] as [string, string[]][]) : []),
		[`Installing the tools (${TOOLS[language]})`, ["install", "--quiet"]],
		["Installing the kit's packages", KIT_PACKAGES],
		// A starter ships a complete lockfile and installs from it. An empty project's package.json comes without one, so pnpm resolves it (it freezes the lockfile where CI=true).
		...(!adopted && fs.existsSync(path.join(dir, "package.json"))
			? ([
					[
						"Installing the packages",
						["exec", "--", "pnpm", "install", frozen ? "--frozen-lockfile" : "--no-frozen-lockfile", "--silent"],
					],
				] as [string, string[]][])
			: []),
		["Generating files and setting up the hooks", ["run", "install"]],
		// An adopted project's files are its owner's, formatted or not as they keep them.
		...(!committed && !adopted && fs.existsSync(path.join(dir, "biome.json"))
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

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { printJsonError } from "../../base/logger.ts";
import { isLanguage } from "../../domain/add-ons/language.ts";
import {
	type AddOnChoices,
	addOnsByLanguage,
	flagProblem,
	NONE,
	settleChoices,
	valuesOf,
} from "../../domain/add-ons/questions.ts";
import { CLASH_SUFFIX } from "../../domain/agent-files/agent-files.ts";
import { changeAddOns, recordedChoices } from "../../domain/game/change-add-ons.ts";
import { installDependencies } from "../../domain/game/install-dependencies.ts";
import { readOrigin } from "../../domain/game/origin.ts";
import type { GameSpec } from "../../domain/game/spec.ts";

export const ADD_HELP = `Usage: create-baseplate add --<question> <choice>... [--no-install] [--json]

Run in a game create-baseplate made from its starter: changes its answer to an add-on question
(player data, state, UI, components, assets), as if the game had been made with the new one, and
keeps your own changes. A file the new choice brings that you changed too is merged; where your
edits and the change touch the same lines, the new version is left beside yours as
<file>.baseplate-new. none takes an add-on out. Then it installs what the new choice needs.

Without a choice, it lists the game's add-ons and what each can be. Where the code's folders go
(--layout, --places, --managed) is the game's shape, which add can't change.

Options:
  --no-install  don't install the packages and tools the change brings (mise run install does)
  --json        print one JSON result on stdout, for agents and scripts`;

const fail = (json: boolean, message: string) => {
	if (json) printJsonError(message);
	else console.error(`✗ ${message}`);
	return 1;
};

/**
 * Creating a game formats it with its Biome, where it has a biome.json, which can change a file as the
 * template writes it: the renders add compares are formatted the same way, with the game's own Biome.
 * Nothing when the game's Biome isn't installed, as when it was created without the install.
 */
function biomeFormatter(dir: string): ((render: string) => void) | undefined {
	if (!fs.existsSync(path.join(dir, "biome.json"))) return undefined;
	const which = spawnSync("mise", ["which", "biome"], {
		cwd: dir,
		encoding: "utf8",
		shell: process.platform === "win32",
	});
	const biome = which.status === 0 ? which.stdout.trim() : "";
	if (biome === "") return undefined;
	return (render) => {
		spawnSync(biome, ["check", "--write", "--no-errors-on-unmatched", "."], { cwd: render, stdio: "ignore" });
	};
}

/** `--name value` and `--name=value` pairs, or the first argument that is neither. */
function parseChoices(args: readonly string[]): { given: Record<string, string> } | { problem: string } {
	const given: Record<string, string> = {};
	for (let i = 0; i < args.length; i++) {
		const arg = args[i] ?? "";
		const match = /^--([a-z-]+)(?:=(.*))?$/.exec(arg);
		if (match === null) return { problem: `${arg} isn't an option: write --<question> <choice>, as --data lapis.` };
		const [, name = "", inline] = match;
		const value = inline ?? args[++i];
		if (value === undefined || value.startsWith("--")) return { problem: `--${name} needs a choice.` };
		given[name] = value;
	}
	return { given };
}

/**
 * `create-baseplate add`, run in a starter game: changes its add-on choices (changeAddOns), then
 * installs what they need. Returns the exit code: 1 when it changed nothing for a reason, or left a
 * clash to merge.
 */
export async function runAdd(
	version: string,
	args: readonly string[],
	keepToolingTests: boolean,
	dir = process.cwd(),
): Promise<number> {
	if (args.includes("--help") || args.includes("-h")) {
		console.log(ADD_HELP);
		return 0;
	}
	const json = args.includes("--json");
	const install = !args.includes("--no-install");
	const origin = readOrigin(dir);
	if (origin?.name === undefined)
		return fail(json, "No game here: run create-baseplate add in a game created by create-baseplate.");
	if (origin.adopted !== undefined || origin.start !== "starter")
		return fail(
			json,
			"This project didn't start from the starter, so it has no add-ons to change: add a library the way AGENTS.md says.",
		);
	const { name, language } = origin;
	if (!isLanguage(language)) return fail(json, `This create-baseplate has no ${language} template.`);
	if (origin.version !== version)
		return fail(
			json,
			`This game pins create-baseplate ${origin.version ?? "none"}, and this is ${version}: move the pin in .baseplate/project.json to ${version} and run create-baseplate sync first, or run the version the game pins.`,
		);
	const current = recordedChoices(language, origin.addOns);
	if ("problem" in current)
		return fail(json, `This create-baseplate can't read the game's add-ons: ${current.problem}`);
	const stack = addOnsByLanguage[language].filter((addOn) => addOn.group === "stack");

	const parsed = parseChoices(args.filter((arg) => arg !== "--json" && arg !== "--no-install"));
	if ("problem" in parsed) return fail(json, parsed.problem);
	const given = parsed.given;
	if (Object.keys(given).length === 0) {
		const questions = Object.fromEntries(stack.map((addOn) => [addOn.name, valuesOf(addOn)]));
		const addOns = Object.fromEntries(stack.map((addOn) => [addOn.name, current.choices[addOn.name]]));
		if (json) console.log(JSON.stringify({ ok: true, addOns, questions }));
		else {
			console.log("This game's add-ons, and what each can be:");
			for (const addOn of stack)
				console.log(
					`  --${addOn.name} ${current.choices[addOn.name]}  (${valuesOf(addOn).join(", ")}: ${addOn.topic})`,
				);
			console.log("Change one with mise run add -- --<question> <choice>.");
		}
		return 0;
	}
	for (const question of Object.keys(given)) {
		const addOn = addOnsByLanguage[language].find((candidate) => candidate.name === question);
		if (addOn?.group === "shape")
			return fail(
				json,
				`--${question} is the game's shape, where its files go, which add can't change: create a game with it and move your code in.`,
			);
	}
	const problem = flagProblem(language, given);
	if (problem !== undefined) return fail(json, problem);
	const changes = Object.entries(given).filter(([question, value]) => current.choices[question] !== value);
	if (changes.length === 0) {
		if (json) console.log(JSON.stringify({ ok: true, addOns: current.choices, unchanged: true }));
		else console.log("The game already has those add-ons: nothing to change.");
		return 0;
	}
	const settled = settleChoices(language, { ...current.choices, ...given });
	if ("problem" in settled) return fail(json, settled.problem);

	const spec = (choices: AddOnChoices): GameSpec => ({
		name,
		language,
		start: "starter",
		choices,
		agents: origin.agents,
		version,
	});
	const result = changeAddOns(dir, spec(current.choices), spec(settled.choices), {
		keepToolingTests,
		format: biomeFormatter(dir),
	});
	const clashes = result.clashes.map((file) => file + CLASH_SUFFIX);
	const before = Object.fromEntries(changes.map(([question]) => [question, current.choices[question]]));
	// Code of the game's own that uses the library it had keeps using it: the check shows where.
	const replaced = Object.values(before).filter((value) => value !== NONE);
	const warnings: string[] = [];
	const dataBefore = before.data;
	const dataAfter = settled.choices.data;
	if (dataBefore !== undefined && dataBefore !== NONE && dataAfter !== NONE) {
		warnings.push(
			`Players' saved data doesn't move from ${dataBefore} to ${dataAfter}: both keep it in the DataStore named PlayerData, under the same keys, in formats the other can't read, so a game with live players would fail to load their data. Swap only before the game has players, or give the new library's store another name and move the data yourself.`,
		);
	}

	let installError: string | undefined;
	const needsInstall = result.changed.packages || result.changed.wally || result.changed.tools;
	if (install && needsInstall) {
		installError = await installDependencies(dir, result.changed.tools, language, (step) => {
			if (!json) console.log(`${step}…`);
		});
	}
	if (json) {
		console.log(
			JSON.stringify({
				ok: installError === undefined,
				addOns: settled.choices,
				written: result.written,
				merged: result.merged,
				removed: result.remove,
				kept: result.kept,
				skipped: result.skipped,
				clashes,
				warnings,
				...(installError === undefined ? {} : { error: installError }),
				nextSteps: [
					...(!install && needsInstall ? ["mise run install"] : []),
					...clashes.map((clash) => `merge ${clash} into ${clash.slice(0, -CLASH_SUFFIX.length)}, then delete it`),
					"mise run check",
				],
			}),
		);
	} else {
		for (const [question, value] of changes) console.log(`--${question}: ${before[question]} → ${value}`);
		for (const file of result.written) console.log(`wrote ${file}`);
		for (const file of result.merged) console.log(`merged your edits into ${file}`);
		for (const file of result.remove) console.log(`removed ${file}`);
		for (const file of result.kept)
			console.log(
				`! kept ${file}: the new choice doesn't have it, but you changed it, so it's yours to delete or keep`,
			);
		for (const file of result.skipped) console.log(`! left out ${file}: you deleted it, and the new choice changes it`);
		for (const clash of clashes) {
			const file = clash.slice(0, -CLASH_SUFFIX.length);
			console.log(`✗ ${file}: your edits and the change touch the same lines.`);
			console.log(`  The new version is in ${clash}: merge what you want of it into ${file}, then delete it.`);
		}
		for (const warning of warnings) console.log(`! ${warning}`);
		if (replaced.length > 0)
			console.log(`Code of your own that uses ${replaced.join(", ")} still does: mise run check shows where.`);
		if (installError !== undefined) console.error(installError);
		else if (!install && needsInstall) console.log("Next: mise run install, then mise run check.");
		else console.log("Next: mise run check, and git diff to look the change over.");
	}
	return installError !== undefined || clashes.length > 0 ? 1 : 0;
}

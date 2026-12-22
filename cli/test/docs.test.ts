import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { nextSteps } from "../src/commands/create/next-steps.ts";
import { languages } from "../src/domain/add-ons/language.ts";
import { addOns, valuesOf } from "../src/domain/add-ons/questions.ts";
import { CLI, test } from "./helpers.ts";

const PAGE = fs.readFileSync(path.resolve(import.meta.dirname, "../../www/src/content/docs/cli.md"), "utf8");

test("the CLI's page names every language, add-on flag and choice", () => {
	const missing = [
		...["starter", "empty", ...languages.map(({ value }) => value), ...addOns.flatMap(valuesOf)].map(
			(choice) => `\`${choice}\``,
		),
		...addOns.map(({ name }) => `--${name}`),
	].filter((name) => !PAGE.includes(name));
	assert.deepEqual(missing, []);
});

test("the CLI's page and its --help name the same flags", () => {
	const flagsIn = (text: string) => new Set([...text.matchAll(/(?<![\w-])--[a-z][\w-]*/g)].map(([flag]) => flag));
	const help = ["", "adopt", "setup", "upgrade", "sync", "doc", "doctor"].map((command) => {
		const run = spawnSync("node", [CLI, ...(command === "" ? [] : [command]), "--help"], { encoding: "utf8" });
		assert.equal(run.status, 0, `${command} --help: ${run.stderr}`);
		return run.stdout;
	});
	const known = flagsIn(help.join("\n"));
	const documented = flagsIn(PAGE.replace(/```json\n.+\n```/, ""));
	assert.deepEqual([...known].filter((flag) => !documented.has(flag)).sort(), ["--help", "--version"]);
	assert.deepEqual(
		[...documented].filter((flag) => !known.has(flag)),
		[],
	);
});

test("the CLI's page shows the next steps a new game prints", () => {
	const example = /```json\n(.+)\n```/.exec(PAGE)?.[1] ?? "";
	const { nextSteps: shown } = JSON.parse(example) as { nextSteps: string[] };
	assert.deepEqual(
		shown,
		nextSteps(path.resolve("my-game"), { installed: true, setup: "", commit: false, place: "" }),
	);
});

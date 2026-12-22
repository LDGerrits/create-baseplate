import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { nextSteps } from "../src/commands/create/next-steps.ts";
import { languages } from "../src/domain/add-ons/language.ts";
import { addOns, valuesOf } from "../src/domain/add-ons/questions.ts";
import { CLI, test } from "./helpers.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PAGES = "www/src/content/docs";
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
const filesIn = (folder: string, ending: string) =>
	fs
		.readdirSync(path.join(ROOT, folder), { recursive: true, encoding: "utf8" })
		.filter((file) => file.endsWith(ending))
		.map((file) => `${folder}/${file.split(path.sep).join("/")}`);
const flagsIn = (text: string) => new Set([...text.matchAll(/(?<![\w-])--[a-z][\w-]*/gi)].map(([flag]) => flag));

const PAGE = read(`${PAGES}/cli.md`);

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
	assert.deepEqual(shown, nextSteps(path.resolve("my-game"), { installed: true, setup: "", commit: false, place: "" }));
});

test("the docs name only tasks, task flags and topics a game has", () => {
	const tooling = "cli/template/shared/.baseplate/tooling";
	const bases = languages.map(({ value }) => `cli/template/${value}/base`);
	const tasksToml = [`${tooling}/tasks.toml`, ...bases.map((base) => `${base}/mise.toml`)].map(read).join("\n");
	const tasks = new Set([...tasksToml.matchAll(/^\[(?:tasks\.)?"?([\w:-]+)"?\]/gm)].map((match) => match[1]));
	const scripts = ["scripts", "lib"]
		.flatMap((folder) => filesIn(`${tooling}/${folder}`, ".ts"))
		.filter((file) => !file.endsWith(".test.ts"));
	// jest-roblox takes --gameOutput from the task.
	const flags = flagsIn([tasksToml, ...scripts.map(read), "--gameOutput"].join("\n"));
	const docs = [
		...filesIn(PAGES, ".md"),
		...["cli/template/shared", ...bases].flatMap((folder) => filesIn(`${folder}/.agents/skills`, ".md")),
		...bases.flatMap((base) => [`${base}/AGENTS.md`, `${base}/README.md`]),
		...languages.map(({ value }) => `cli/template/${value}/empty/README.md`),
	];
	const missing = docs.flatMap((file) =>
		[...read(file).matchAll(/mise run ([\w:-]+)([^`\n#]*)/g)].flatMap(([command, task = "", rest = ""]) => {
			const topic = task === "doc" ? /^ ([\w-]+)/.exec(rest)?.[1] : undefined;
			const found =
				tasks.has(task) &&
				[...flagsIn(rest)].every((flag) => flags.has(flag)) &&
				(topic === undefined || fs.existsSync(path.join(ROOT, PAGES, `${topic}.md`)));
			return found ? [] : [`${file}: ${command.trim()}`];
		}),
	);
	assert.deepEqual(missing, []);
});

test("the docs name only tasks, task flags and topics a game has", () => {
	const tooling = "cli/template/shared/.baseplate/tooling";
	const bases = languages.map(({ value }) => `cli/template/${value}/base`);
	const tasksToml = [`${tooling}/tasks.toml`, ...bases.map((base) => `${base}/mise.toml`)].map(read).join("\n");
	const tasks = new Set([...tasksToml.matchAll(/^\[(?:tasks\.)?"?([\w:-]+)"?\]/gm)].map((match) => match[1]));
	const scripts = ["scripts", "lib"]
		.flatMap((folder) => filesIn(`${tooling}/${folder}`, ".ts"))
		.filter((file) => !file.endsWith(".test.ts"));
	// jest-roblox takes --gameOutput from the task.
	const flags = flagsIn([tasksToml, ...scripts.map(read), "--gameOutput"].join("\n"));
	const docs = [
		...filesIn(PAGES, ".md"),
		...["cli/template/shared", ...bases].flatMap((folder) => filesIn(`${folder}/.agents/skills`, ".md")),
		...bases.flatMap((base) => [`${base}/AGENTS.md`, `${base}/README.md`]),
		...languages.map(({ value }) => `cli/template/${value}/empty/README.md`),
	];
	const missing = docs.flatMap((file) =>
		[...read(file).matchAll(/mise run ([\w:-]+)([^`\n#]*)/g)].flatMap(([command, task = "", rest = ""]) => {
			const topic = task === "doc" ? /^ ([\w-]+)/.exec(rest)?.[1] : undefined;
			const found =
				tasks.has(task) &&
				[...flagsIn(rest)].every((flag) => flags.has(flag)) &&
				(topic === undefined || fs.existsSync(path.join(ROOT, PAGES, `${topic}.md`)));
			return found ? [] : [`${file}: ${command.trim()}`];
		}),
	);
	assert.deepEqual(missing, []);
});

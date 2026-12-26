import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { languages } from "../src/domain/add-ons/language.ts";
import { addOns, valuesOf } from "../src/domain/add-ons/questions.ts";
import { isSynced, syncRoots } from "../src/domain/agent-files/agent-files.ts";
import { composeKit } from "../src/domain/kit/compose.ts";
import {
	holds,
	isKitFile,
	type Kit,
	kitEntry,
	kitOf,
	type Model,
	modelOf,
	TASKS_FILE,
	tasksLeftOut,
} from "../src/domain/kit/kit.ts";
import { readTools } from "../src/domain/kit/mise-file.ts";
import { removeTasks } from "../src/domain/kit/tasks.ts";
import { tempDir } from "./helpers.ts";

const TEMPLATE = path.resolve(import.meta.dirname, "../template");
const STARTER = [
	"src",
	"tests",
	"world",
	"AGENTS.md",
	"README.md",
	"package.json",
	"mise.toml",
	"mise.lock",
	".gitignore",
];
const SCRIPTS = ".baseplate/tooling/scripts";
const has = (kit: Kit, model: Model, file: string) => kitEntry(kit, model, file) !== undefined;
const PUBLISH = [".github", "workflows", "publish.yml"].join("/");

for (const { value: language } of languages) {
	const base = path.join(TEMPLATE, language, "base");
	const kit = kitOf(language);
	const model = modelOf(base);
	const tasks = fs.readFileSync(path.join(base, TASKS_FILE), "utf8");

	test(`${language}: every path kit.json lists is in base, once, and none is the starter's`, () => {
		const listed = kit.entries.flatMap((entry) => entry.paths ?? []);
		for (const file of new Set(listed)) {
			const entries = kit.entries.filter((entry) => (entry.paths ?? []).includes(file));
			if (entries.length === 1) continue;
			const choices = entries.map((entry) => JSON.stringify(entry.when ?? null));
			assert.equal(new Set(choices).size, entries.length, `${file} is listed twice, for the same condition`);
		}
		for (const entry of kit.entries) {
			assert.ok((entry.paths ?? []).length + (entry.tasks ?? []).length > 0, `${entry.name} lists nothing`);
		}
		for (const file of listed) {
			assert.ok(fs.lstatSync(path.join(base, file), { throwIfNoEntry: false }) !== undefined, `${file} is in base`);
			assert.ok(!file.endsWith(".gitignore"), `${file}: kit files are copied by name`);
			assert.ok(
				!STARTER.some((starter) => file === starter || file.startsWith(`${starter}/`)),
				`${file} is the starter's, not the kit's`,
			);
		}
	});

	test(`${language}: every condition of kit.json can be told from the model`, () => {
		for (const { when } of [...kit.entries, ...(kit.edits ?? []), ...(kit.tools ?? []), ...(kit.packages ?? [])]) {
			assert.equal(typeof holds(model, when), "boolean");
		}
	});

	test(`${language}: the tools and packages kit.json names are base's`, () => {
		const text = fs.readFileSync(path.join(base, "mise.toml"), "utf8");
		const pinned = readTools(text).map((tool) => tool.name);
		for (const { name } of kit.tools ?? []) assert.ok(pinned.includes(name), `mise.toml pins ${name}`);
		if (kit.packages?.length === 0) return;
		const { devDependencies } = JSON.parse(fs.readFileSync(path.join(base, "package.json"), "utf8"));
		for (const { name } of kit.packages ?? []) assert.ok(name in devDependencies, `package.json has ${name}`);
	});

	test(`${language}: the tasks and edits kit.json names are in the task file and the kit's files`, () => {
		for (const task of kit.entries.flatMap((entry) => entry.tasks ?? [])) {
			assert.match(tasks, new RegExp(`^\\[("?)${task}\\1\\]$`, "m"), `${task} is a task`);
		}
		for (const [index, edit] of (kit.edits ?? []).entries()) {
			assert.ok(isKitFile(kit, edit.file), `${edit.file} is a kit file`);
			const sources = [
				path.join(base, edit.file),
				...kit.entries
					.filter((entry) => entry.from !== undefined)
					.map((entry) => path.join(TEMPLATE, language, entry.from ?? "", edit.file)),
			].filter((file) => fs.existsSync(file));
			const texts = [
				...sources.map((file) => fs.readFileSync(file, "utf8")),
				...(kit.edits ?? [])
					.slice(0, index)
					.filter((earlier) => earlier.file === edit.file)
					.map((earlier) => earlier.to),
			];
			assert.ok(
				texts.some((text) => {
					const start = text.indexOf(edit.from);
					return start !== -1 && text.includes(edit.through ?? "", start + edit.from.length);
				}),
				`${edit.file} has the text to replace: ${edit.from.slice(0, 60)}`,
			);
			assert.doesNotMatch(
				edit.from,
				/@[0-9a-f]{40}/,
				`${edit.file}: an update of the pinned action would break this edit; give its start, and \`through\` for its end`,
			);
		}
	});

	test(`${language}: an entry's variant folder holds each file it lists`, () => {
		for (const entry of kit.entries) {
			if (entry.from === undefined) continue;
			for (const file of entry.paths ?? []) {
				assert.ok(
					fs.existsSync(path.join(TEMPLATE, language, entry.from, file)),
					`${entry.name}: ${file} is in ${entry.from}`,
				);
			}
		}
	});

	test(`${language}: a script only some games get takes its test along`, () => {
		for (const { name, when, paths = [] } of kit.entries) {
			for (const script of paths.filter((file) => when !== undefined && file.endsWith(".ts"))) {
				const own = script.replace(/(?:\.test)?\.ts$/, ".test.ts");
				if (fs.existsSync(path.join(base, own))) assert.ok(paths.includes(own), `${name} lists ${own}`);
			}
		}
	});

	test(`${language}: the world's tooling is the kit's only where the world is in files`, () => {
		const full = { ...model, managed: "full" } as Model;
		const partial = { ...model, managed: "partial" } as Model;
		assert.ok(has(kit, full, `${SCRIPTS}/world-session.ts`));
		assert.ok(!has(kit, partial, `${SCRIPTS}/world-session.ts`));
		assert.ok(has(kit, partial, `${SCRIPTS}/studio-session.ts`), "the rest of the tooling stays");
		assert.ok(has(kit, partial, `${SCRIPTS}/dev.ts`));
		assert.ok(!has(kit, full, `${SCRIPTS}/dev.ts`));
		assert.ok(!has(kit, partial, PUBLISH));
		assert.deepEqual(tasksLeftOut(kit, partial).sort(), [
			"cost",
			"publish",
			"publish:build",
			"save",
			"studio:restart",
			"world:pull",
		]);
		const empty = { ...partial, starter: false };
		assert.ok(has(kit, partial, `${SCRIPTS}/render.ts`), "a starter's render also pictures what its code builds");
		assert.ok(!has(kit, empty, `${SCRIPTS}/render.ts`), "an empty project has no r-object");
		assert.ok(tasksLeftOut(kit, empty).includes("render"));
		assert.deepEqual(tasksLeftOut(kit, full), []);
	});

	test(`${language}: composing writes what the model's kit lists and nothing of the starter`, () => {
		const dir = path.join(tempDir(), "game");
		fs.mkdirSync(dir);
		fs.writeFileSync(path.join(dir, "mise.toml"), "");
		fs.mkdirSync(path.join(dir, ".baseplate"));
		fs.writeFileSync(
			path.join(dir, ".baseplate", "project.json"),
			JSON.stringify({ language, addOns: { managed: "partial", assets: "none" } }),
		);
		const written = composeKit(dir, language);
		assert.ok(written.includes(`${SCRIPTS}/dev.ts`));
		assert.ok(!written.includes(`${SCRIPTS}/assets.ts`));
		assert.ok(written.includes(".claude/skills"), "a link of the kit is made");
		assert.equal(fs.readlinkSync(path.join(dir, ".claude/skills")), "../.agents/skills");
		assert.ok(written.every((file) => isKitFile(kit, file)));
		assert.ok(!fs.existsSync(path.join(dir, "src")));
		const left = fs.readFileSync(path.join(dir, TASKS_FILE), "utf8");
		assert.doesNotMatch(left, /^\[(sync|publish|assets)\]$/m);
		assert.match(left, /^\[check\]$/m);
		assert.match(left, /game\.project\.json \(the code as a game/, "the partial game's wording");
	});
}

type Json = Record<string, unknown>;
const readJson = (...file: string[]) => JSON.parse(fs.readFileSync(path.join(TEMPLATE, ...file), "utf8")) as Json;

/** A misspelt field would be left unread: an entry without its `when` goes to every project. */
function onlyFields(what: string, item: Json, fields: string[]) {
	assert.deepEqual(
		Object.keys(item).filter((key) => !fields.includes(key)),
		[],
		`${what} has only the fields the CLI reads: ${fields.join(", ")}`,
	);
}

test("kit.json has no field the CLI doesn't read", () => {
	const lists = {
		entries: ["name", "when", "paths", "tasks", "from"],
		edits: ["when", "file", "from", "through", "to"],
		tools: ["name", "when"],
		packages: ["name", "when"],
	};
	for (const folder of ["", ...languages.map((language) => language.value)]) {
		const kit = readJson(folder, "kit.json");
		onlyFields(`${folder}/kit.json`, kit, [...Object.keys(lists), "ownedTools"]);
		for (const [list, fields] of Object.entries(lists)) {
			for (const item of (kit[list] ?? []) as Json[]) {
				onlyFields(`${folder}/kit.json: ${item.name ?? item.file}`, item, fields);
			}
		}
	}
});

test("each folder of extras/ is a choice of a question, and its addon.json names what the base and the CLI have", () => {
	const choices = addOns.flatMap((addOn) => valuesOf(addOn).map((value) => path.join(addOn.name, value)));
	for (const { value: language } of languages) {
		const extras = path.join(TEMPLATE, language, "extras");
		for (const question of fs.readdirSync(extras)) {
			for (const choice of fs.readdirSync(path.join(extras, question))) {
				const folder = path.join(question, choice);
				assert.ok(choices.includes(folder), `extras/${folder} is one of ${choices.join(", ")}`);
				if (!fs.existsSync(path.join(extras, folder, "addon.json"))) continue;
				const manifest = readJson(language, "extras", folder, "addon.json");
				onlyFields(folder, manifest, ["removeFiles", "replaceAgentsSection", "replaceText"]);
				for (const edit of (manifest.replaceText ?? []) as Json[]) onlyFields(folder, edit, ["file", "from", "to"]);
				for (const file of (manifest.removeFiles ?? []) as string[]) {
					assert.ok(
						fs.existsSync(path.join(TEMPLATE, language, "base", file)),
						`${folder} removes ${file}, which is in base`,
					);
				}
			}
		}
	}
});

const TASKS = `# Baseplate's tasks.

[deps]
hide = true
run = "a"

["test:engine"]
description = "b"
run = "b"

[check]
run = "c"
`;

test("removes a task whole, with its quoted name, and keeps the others as they were", () => {
	const without = TASKS.replace('["test:engine"]\ndescription = "b"\nrun = "b"\n\n', "");
	assert.equal(removeTasks(TASKS, ["test:engine"]), without);
	assert.equal(removeTasks(TASKS, ["check"]), `${TASKS.slice(0, TASKS.indexOf("[check]")).trimEnd()}\n`);
	assert.equal(removeTasks(TASKS, []), TASKS);
});

test("a condition holds when every field it names has one of the values", () => {
	const model = { managed: "partial", tools: { stylua: true } } as unknown as Model;
	assert.ok(holds(model, undefined));
	assert.ok(holds(model, { managed: "partial", "tools.stylua": true }));
	assert.ok(holds(model, { managed: ["full", "partial"] }));
	assert.ok(!holds(model, { managed: "full" }));
	assert.throws(() => holds(model, { "tools.selene": true }), /tools\.selene=true/, "a field the model lacks");
	assert.throws(() => holds(model, { "tools.stylua": "true" }), /tools\.stylua=true/, "a value of another type");
});

test("the longest path covering a file decides whether the kit has it", () => {
	const kit: Kit = {
		entries: [
			{ name: "a", paths: ["x"] },
			{ name: "b", when: { managed: "full" }, paths: ["x/y"] },
		],
	};
	assert.ok(isKitFile(kit, "x/z") && isKitFile(kit, "x/y/w") && !isKitFile(kit, "xy"));
	assert.ok(has(kit, { managed: "partial" } as Model, "x/z"));
	assert.ok(!has(kit, { managed: "partial" } as Model, "x/y/w"));
});

test("sync takes its files from kit.json: the kit's paths and AGENTS.md, without the tooling", () => {
	for (const { value: language } of languages) {
		const kit = kitOf(language);
		const roots = syncRoots(kit);
		assert.ok(roots.includes("AGENTS.md"), language);
		assert.ok(roots.includes(".githooks"), `${language}: the commit hook`);
		assert.ok(roots.includes(".claude/settings.json"), language);
		assert.ok(!roots.some((root) => root.startsWith(".baseplate/tooling")), `${language}: replaced whole`);
		assert.ok(isSynced(kit, ".githooks/pre-commit"), language);
		assert.ok(isSynced(kit, "rbx-forge.config.ts") || language === "typescript", language);
		assert.ok(!isSynced(kit, ".baseplate/tooling/scripts/check.ts"), language);
		assert.ok(isSynced(kit, ".github/workflows/ci.yml"), `${language}: its action pins move with each release`);
		assert.ok(!isSynced(kit, "src/server/main.server.ts"), `${language}: the starter's`);
	}
});

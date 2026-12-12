import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { templateBase } from "../src/base/template.ts";
import { languages } from "../src/domain/add-ons/language.ts";
import { isSynced, syncRoots } from "../src/domain/agent-files/agent-files.ts";
import { composeKit } from "../src/domain/kit/compose.ts";
import {
	fieldOf,
	holds,
	isKitFile,
	type Kit,
	kitHas,
	kitOf,
	type Model,
	modelOf,
	TASKS_FILE,
	tasksLeftOut,
} from "../src/domain/kit/kit.ts";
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

	test(`${language}: every condition names a field of the model, with a value of its type`, () => {
		const conditions = [
			...kit.entries.map((entry) => ({ what: entry.name, when: entry.when })),
			...(kit.edits ?? []).map((edit) => ({ what: `edit of ${edit.file}`, when: edit.when })),
		];
		for (const { what, when } of conditions) {
			for (const [field, wanted] of Object.entries(when ?? {})) {
				const have = fieldOf(model, field);
				assert.notEqual(have, undefined, `${what}: the model has no field ${field}`);
				for (const value of Array.isArray(wanted) ? wanted : [wanted]) {
					assert.equal(typeof value, typeof have, `${what}: ${field} is a ${typeof have}`);
				}
			}
		}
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
				texts.some((text) => text.includes(edit.from)),
				`${edit.file} has the text to replace: ${edit.from.slice(0, 60)}`,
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

	test(`${language}: the world's tooling is the kit's only where the world is in files`, () => {
		const full = { ...model, managed: "full" } as Model;
		const partial = { ...model, managed: "partial" } as Model;
		assert.ok(kitHas(kit, full, `${SCRIPTS}/world-session.ts`));
		assert.ok(!kitHas(kit, partial, `${SCRIPTS}/world-session.ts`));
		assert.ok(kitHas(kit, partial, `${SCRIPTS}/studio-session.ts`), "the rest of the tooling stays");
		assert.ok(kitHas(kit, partial, `${SCRIPTS}/dev.ts`));
		assert.ok(!kitHas(kit, full, `${SCRIPTS}/dev.ts`));
		assert.ok(!kitHas(kit, partial, PUBLISH));
		assert.deepEqual(tasksLeftOut(kit, partial).sort(), [
			"publish",
			"publish:build",
			"render",
			"save",
			"studio:restart",
		]);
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
	assert.ok(!holds(model, { "tools.selene": true }), "a field the model lacks never holds");
});

test("the longest path covering a file decides whether the kit has it", () => {
	const kit: Kit = {
		entries: [
			{ name: "a", paths: ["x"] },
			{ name: "b", when: { managed: "full" }, paths: ["x/y"] },
		],
	};
	assert.ok(isKitFile(kit, "x/z") && isKitFile(kit, "x/y/w") && !isKitFile(kit, "xy"));
	assert.ok(kitHas(kit, { managed: "partial" } as Model, "x/z"));
	assert.ok(!kitHas(kit, { managed: "partial" } as Model, "x/y/w"));
});

test("a game's Renovate leaves the tools the kit owns alone: they move with create-baseplate", () => {
	for (const { value: language } of languages) {
		const kit = kitOf(language);
		const renovate = JSON.parse(
			fs.readFileSync(path.join(templateBase(language), ".github", "renovate.json"), "utf8"),
		) as { packageRules: { matchPackageNames?: string[]; enabled?: boolean }[] };
		const off = renovate.packageRules
			.filter((rule) => rule.enabled === false)
			.flatMap((rule) => rule.matchPackageNames ?? []);
		assert.ok((kit.ownedTools ?? []).length > 0);
		for (const tool of kit.ownedTools ?? []) {
			const repo = tool.replace(/^github:/, "");
			assert.ok(off.includes(repo) && off.includes(tool), `${language}: Renovate updates ${tool}`);
		}
	}
});

test("sync takes its files from kit.json: the kit's paths and AGENTS.md, without the tooling or a marked entry", () => {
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
		assert.ok(!isSynced(kit, ".github/workflows/ci.yml"), `${language}: Renovate's`);
		assert.ok(!isSynced(kit, "src/server/main.server.ts"), `${language}: the starter's`);
		for (const entry of kit.entries.filter((one) => one.unsynced !== undefined)) {
			assert.ok(
				(entry.paths ?? []).every((listed) => listed.startsWith(".github/workflows/")),
				`${language}: ${entry.name} is left out of sync for a reason that only workflows have`,
			);
		}
	}
});

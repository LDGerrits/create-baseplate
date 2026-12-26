import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { placesExtra } from "../src/domain/places/place-steps.ts";
import { create, tasksOf, tempDir, test } from "./helpers.ts";
import { MAIN_VARIANTS } from "./variants.ts";

const taskNames = (miseToml: string) =>
	new Set([...miseToml.matchAll(/^\[(?:tasks\.)?("?)([\w:-]+)\1\]/gm)].map((match) => match[2] ?? ""));

function docs(dir: string): [string, string][] {
	const skills = path.join(dir, ".agents", "skills");
	const files = [
		"AGENTS.md",
		"README.md",
		...fs.readdirSync(skills).flatMap((skill) =>
			fs
				.readdirSync(path.join(skills, skill))
				.filter((file) => file.endsWith(".md"))
				.map((file) => path.join(".agents", "skills", skill, file)),
		),
	];
	return files.map((file) => [file, fs.readFileSync(path.join(dir, file), "utf8")]);
}

const mostBytes = (flags: string[]) => {
	if (flags.includes("empty")) return 10_000;
	return flags.includes("multi") ? 14_000 : 11_500;
};

for (const flags of MAIN_VARIANTS) {
	test(`what the docs name exists in a game made with ${flags.join(" ") || "the defaults"}`, () => {
		const cwd = tempDir();
		const run = create(cwd, "game", ...flags);
		assert.equal(run.status, 0, run.stderr);
		const dir = path.join(cwd, "game");
		const tasks = taskNames(tasksOf(dir));
		const skills = new Set(fs.readdirSync(path.join(dir, ".agents", "skills")));
		const missing: string[] = [];
		for (const skill of skills) {
			if (!fs.existsSync(path.join(dir, ".agents", "skills", skill, "SKILL.md"))) missing.push(`${skill}/SKILL.md`);
		}
		for (const [file, text] of docs(dir)) {
			for (const [, task = ""] of text.matchAll(/`mise run ([\w:-]+)/g)) {
				if (!tasks.has(task)) missing.push(`${file}: mise task ${task}`);
			}
			for (const [, skill = ""] of text.matchAll(/\.agents\/skills\/([\w-]+)\//g)) {
				if (!skills.has(skill)) missing.push(`${file}: skill ${skill}`);
			}
			for (const [, skill = ""] of text.matchAll(/^\| .+ \| `([\w-]+)` \|$/gm)) {
				if (file === "AGENTS.md" && !skills.has(skill)) {
					missing.push(`${file}: skill ${skill} in the table`);
				}
			}
			for (const [, script = ""] of text.matchAll(/`((?:scripts|\.agents)\/[\w./-]+\.(?:ts|luau|sh|mjs))`/g)) {
				if (!fs.existsSync(path.join(dir, script))) missing.push(`${file}: ${script}`);
			}
			for (const [, file2 = ""] of text.matchAll(/`require\([\w.]+\)` is `([\w./<>-]+)`/g)) {
				if (!fs.existsSync(path.join(dir, file2))) missing.push(`${file}: the required ${file2}`);
			}
			for (const [, linked = ""] of text.matchAll(/\]\(([\w-]+\.md)\)/g)) {
				if (!fs.existsSync(path.join(dir, path.dirname(file), linked))) missing.push(`${file}: link ${linked}`);
			}
			if (/\n\n\n/.test(text)) missing.push(`${file}: two blank lines in a row`);
		}
		const agents = fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8");
		const bytes = Buffer.byteLength(agents);
		assert.ok(
			bytes <= mostBytes(flags),
			`AGENTS.md is ${bytes} bytes, and every session reads all of it: at most ${mostBytes(flags)}. Move what only some work needs to a skill, or say it shorter. Raise the limit only for what every task needs.`,
		);
		for (const skill of skills) {
			if (!agents.includes(`| \`${skill}\` |`)) missing.push(`AGENTS.md: skill ${skill} missing from the table`);
		}
		assert.deepEqual(missing, []);
	});
}

const sectionOf = (text: string, heading: string) => {
	const start = text.indexOf(`## ${heading}\n`);
	const end = text.indexOf("\n## ", start + 1);
	return text.slice(start, end === -1 ? undefined : end).trim();
};

for (const language of ["luau", "typescript"] as const) {
	for (const managed of ["full", "partial"] as const) {
		test(`a ${language} game with several places, map ${managed}: its texts say where a place's files are, as written`, () => {
			const cwd = tempDir();
			const run = create(cwd, "game", "--language", language, "--places", "multi", "--managed", managed);
			assert.equal(run.status, 0, run.stderr);
			const dir = path.join(cwd, "game");
			const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
			assert.equal(
				sectionOf(read("AGENTS.md"), "Where code goes"),
				placesExtra(language, managed, "AGENTS.md").trim(),
				"the add-on's section goes in as written",
			);
			for (const skill of fs.readdirSync(path.join(dir, ".agents", "skills"))) {
				const text = read(`.agents/skills/${skill}/SKILL.md`);
				const noted = /^# .+\n\n> This game has several places/m.test(text);
				assert.equal(
					noted,
					["build-ui", "write-tests", "edit-world", "improve-performance", "save-and-sync"].includes(skill),
					`${skill}'s note on places`,
				);
				assert.equal(text.includes("`projects/common/world/`"), skill === "edit-world" && managed === "full", skill);
			}
		});
	}
}

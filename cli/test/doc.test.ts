import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SIDEBAR } from "../../www/src/sidebar.ts";
import { closestTopic } from "../src/commands/doc/doc-command.ts";
import { copyDocs } from "../src/domain/agent-files/agent-files.ts";
import { test } from "./helpers.ts";

const CLI = path.resolve(import.meta.dirname, "../dist/index.js");
const doc = (...args: string[]) => spawnSync("node", [CLI, "doc", ...args], { encoding: "utf8" });
const PAGES = SIDEBAR.flatMap((group) => group.items);

test("lists every page of the sidebar as a topic", () => {
	const run = doc("--json");
	assert.equal(run.status, 0, run.stderr);
	const result = JSON.parse(run.stdout) as { ok: boolean; topics: { topic: string; description: string }[] };
	assert.equal(result.ok, true);
	assert.deepEqual(
		result.topics.map((topic) => topic.topic),
		PAGES,
	);
	for (const topic of result.topics) assert.notEqual(topic.description, "", topic.topic);
});

test("prints a page without its frontmatter, with links to other pages as commands", () => {
	const run = doc("agents");
	assert.equal(run.status, 0, run.stderr);
	assert.match(run.stdout, /^# How agents work in it\n\n/);
	assert.doesNotMatch(run.stdout, /^---$/m);
	assert.doesNotMatch(run.stdout, /\]\(\/[\w-]+\/(#[^)]*)?\)/);
	const page = fs.readFileSync(path.resolve(import.meta.dirname, "../../www/src/content/docs/cli.md"), "utf8");
	const linked = [...page.matchAll(/\]\(\/([\w-]+)\/(?:#[^)]*)?\)/g)].map((link) => link[1]);
	assert.notDeepEqual(linked, [], "cli.md links another page");
	const shown = doc("cli").stdout;
	for (const topic of linked) assert.match(shown, new RegExp(`\\(create-baseplate doc ${topic}\\)`), topic);
});

test("refuses an unknown topic and names the closest", () => {
	const run = doc("testng", "--json");
	assert.equal(run.status, 1);
	assert.match((JSON.parse(run.stdout) as { error: string }).error, /Did you mean node \S+ doc testing\?/);
});

test("finds the topic a name was meant to be", () => {
	assert.equal(closestTopic("trouble", PAGES), "troubleshooting");
	assert.equal(closestTopic("publsh", PAGES), "publishing");
	assert.equal(closestTopic("zzzz", PAGES), undefined);
});

test("a game's docs hold the pages that apply in it, and link the rest to the website", () => {
	const docs = path.resolve(import.meta.dirname, "../dist/docs");
	const topicsOf = (language: string) => {
		const to = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-docs-"));
		copyDocs(docs, to, language);
		const index = JSON.parse(fs.readFileSync(path.join(to, "topics.json"), "utf8")) as {
			topics: { topic: string }[];
		};
		const names = index.topics.map((topic) => topic.topic);
		assert.deepEqual(
			names.toSorted(),
			fs
				.readdirSync(to)
				.filter((file) => file !== "topics.json")
				.map((file) => file.replace(/\.md$/, ""))
				.toSorted(),
		);
		const text = names.map((name) => fs.readFileSync(path.join(to, `${name}.md`), "utf8")).join("\n");
		fs.rmSync(to, { recursive: true, force: true });
		return { names, text };
	};
	const luau = topicsOf("luau");
	const typescript = topicsOf("typescript");
	for (const creating of ["why", "getting-started", "cli"]) {
		assert.ok(!luau.names.includes(creating) && !typescript.names.includes(creating), creating);
	}
	for (const { text } of [luau, typescript]) {
		assert.match(text, /\(https:\/\/[^)]+\/cli\/\)/);
		assert.doesNotMatch(text, /create-baseplate doc (cli|why|getting-started)\)/);
	}
});

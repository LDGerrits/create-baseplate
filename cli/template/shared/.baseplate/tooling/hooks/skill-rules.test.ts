import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { sessionOf } from "./payload.ts";
import { forgetSkills, newSkills, readRules, skillsRead, skillsReadIn } from "./skill-rules.ts";

const ROOT = path.resolve(import.meta.dirname, "..", "..", "..");

test("every path rule names a skill the game has, with the same globs for Cursor and Copilot", () => {
	const rules = readRules(ROOT);
	assert.ok(rules.length > 0);
	for (const { skill, globs } of rules) {
		assert.ok(globs.length > 0, skill);
		assert.ok(fs.existsSync(path.join(ROOT, ".agents", "skills", skill, "SKILL.md")), skill);
		// A game made with only some agent tools has only those tools' files.
		const cursorFile = path.join(ROOT, ".cursor", "rules", `${skill}.mdc`);
		if (fs.existsSync(cursorFile)) {
			const cursor = fs.readFileSync(cursorFile, "utf8");
			assert.match(cursor, new RegExp(`^globs: ${globs.join(",").replace(/[*.]/g, "\\$&")}$`, "m"), skill);
		}
		const copilotFile = path.join(ROOT, ".github", "instructions", `${skill}.instructions.md`);
		if (fs.existsSync(copilotFile)) {
			assert.ok(fs.readFileSync(copilotFile, "utf8").includes(`applyTo: "${globs.join(",")}"`), skill);
		}
	}
});

test("names each skill once per session", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "skill-rules-"));
	try {
		fs.mkdirSync(path.join(root, ".claude", "rules"), { recursive: true });
		fs.writeFileSync(path.join(root, ".claude", "rules", "write-tests.md"), '---\npaths:\n  - "**/*.spec.ts"\n---\n');
		assert.deepEqual(newSkills(root, ["src/a.spec.ts"], "s1"), ["write-tests"]);
		assert.deepEqual(newSkills(root, ["src/b.spec.ts"], "s1"), []);
		assert.deepEqual(newSkills(root, ["src/b.spec.ts"], "s2"), ["write-tests"]);
		assert.deepEqual(newSkills(root, ["src/a.ts"], "s3"), []);
		assert.deepEqual(newSkills(root, [".codex/.b/.c.spec.ts"], "s3"), ["write-tests"], "a folder with a dot");
		assert.deepEqual(newSkills(root, ["src/a.spec.ts"], undefined), []);
		forgetSkills(root, "s1");
		assert.deepEqual(newSkills(root, ["src/a.spec.ts"], "abc.1/../x"), ["write-tests"]);
		forgetSkills(root, "abc.1/../x");
		assert.deepEqual(newSkills(root, ["src/a.spec.ts"], "abc.1/../x"), ["write-tests"]);
		assert.deepEqual(newSkills(root, ["src/b.spec.ts"], "s1"), ["write-tests"]);
		assert.deepEqual(newSkills(root, [], "s4", ["write-tests"]), []);
		assert.deepEqual(newSkills(root, ["src/a.spec.ts"], "s4"), []);
		assert.deepEqual(newSkills(root, ["src/a.spec.ts"], "s5", ["write-tests"]), []);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test("finds the skills a shell command reads", () => {
	assert.deepEqual(skillsRead("cat .agents/skills/build-ui/SKILL.md .claude/skills/write-tests/SKILL.md; ls"), [
		"build-ui",
		"write-tests",
	]);
	assert.deepEqual(skillsRead("cat .agents/skills/{build-ui,write-tests}/SKILL.md"), ["build-ui", "write-tests"]);
	assert.deepEqual(skillsRead("mise run check"), []);
});

test("skillsReadIn finds the skills the transcript shows read by a file tool or a shell, not those the hook's notes name", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skills-read-"));
	try {
		const transcript = path.join(dir, "session.jsonl");
		const lines = [
			{ type: "tool_use", name: "Read", input: { file_path: "/game/.agents/skills/edit-world/SKILL.md" } },
			{ type: "tool_use", name: "Read", input: { file_path: "C:\\game\\.claude\\skills\\build-ui\\SKILL.md" } },
			{ type: "tool_use", name: "Bash", input: { command: "cat .agents/skills/write-tests/SKILL.md" } },
			{ type: "tool_result", content: "If you haven't read it in this session, read .agents/skills/release/SKILL.md" },
		];
		fs.writeFileSync(transcript, lines.map((line) => JSON.stringify(line)).join("\n"));
		assert.deepEqual(skillsReadIn(transcript).sort(), ["build-ui", "edit-world", "write-tests"]);
		const read = (...given: object[]) => {
			fs.writeFileSync(transcript, given.map((line) => JSON.stringify(line)).join("\n"));
			return skillsReadIn(transcript);
		};
		const bash = (command: string) => ({ type: "tool_use", name: "Bash", input: { command } });
		const cat = (skill: string) => `cat .agents/skills/${skill}/SKILL.md`;
		assert.deepEqual(read(bash(`${cat("drive-studio")}; ${cat("write-tests")}`)), ["drive-studio", "write-tests"]);
		assert.deepEqual(read(bash(`grep -rn "paint(" src; ${cat("build-ui")}`)), ["build-ui"], "after a quote");
		const codex = { type: "function_call", arguments: JSON.stringify({ command: ["bash", "-lc", cat("build-ui")] }) };
		assert.deepEqual(read(codex), ["build-ui"], "Codex");
		const compacted = { type: "system", subtype: "compact_boundary" };
		assert.deepEqual(read(bash(cat("build-ui")), compacted, bash(cat("write-tests"))), ["write-tests"]);
		fs.writeFileSync(transcript, JSON.stringify({ messages: [bash(cat("build-ui"))] }, undefined, 2));
		assert.deepEqual(skillsReadIn(transcript), ["build-ui"], "one JSON document");
		assert.deepEqual(skillsReadIn(path.join(dir, "missing.jsonl")), []);
		assert.deepEqual(skillsReadIn(undefined), []);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("a session is named by Claude Code's, Codex's and Gemini CLI's session_id, or Copilot's sessionId", () => {
	assert.equal(sessionOf({ session_id: "a" }), "a");
	assert.equal(sessionOf({ sessionId: "b" }), "b");
	assert.equal(sessionOf({}), undefined);
});

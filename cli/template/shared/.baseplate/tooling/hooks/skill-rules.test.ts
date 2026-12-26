import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { sessionOf } from "./payload.ts";
import { filesShown, forgetSkills, jobSkills, newSkills, readRules, skillsRead, skillsReadIn } from "./skill-rules.ts";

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
	assert.deepEqual(skillsRead('for s in build-ui write-tests; do echo "== $s"; cat .agents/skills/$s/SKILL.md; done'), [
		"build-ui",
		"write-tests",
	]);
	assert.deepEqual(skillsRead("for s in build-ui\ndo cat .agents/skills/${s}/SKILL.md; done"), ["build-ui"]);
	assert.deepEqual(skillsRead("mise run check"), []);
});

test("a file a shell command shows names its skill before one is written, and once more if it is then unread", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "skill-rules-"));
	try {
		const write = (file: string, text: string) => {
			fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
			fs.writeFileSync(path.join(root, file), text);
		};
		write(".claude/rules/build-ui.md", '---\npaths:\n  - "**/*.tsx"\n---\n');
		write(".claude/rules/upgrade.md", '---\npaths:\n  - "package.json"\n---\n');
		for (const file of ["src/ui/a.tsx", "src/ui/b.tsx", "package.json"]) write(file, "");
		const shown = (command: string) => filesShown(command, root, root);
		assert.deepEqual(shown("cd src && cat ui/{a,b}.tsx | head -5"), ["src/ui/a.tsx", "src/ui/b.tsx"]);
		assert.deepEqual(shown("sed -n 1,20p src/ui/a.tsx; ls src/ui/b.tsx"), ["src/ui/a.tsx"]);
		assert.deepEqual(shown("for f in src/ui/a.tsx; do cat $f; done"), ["src/ui/a.tsx"]);
		assert.deepEqual(shown("cat src/ui/missing.tsx ../other.tsx; mise run ui"), []);
		const look = (session: string, read: string[] = []) => newSkills(root, ["src/ui/a.tsx"], session, read, true);
		assert.deepEqual(look("s1"), ["build-ui"]);
		assert.deepEqual(look("s1"), []);
		assert.deepEqual(newSkills(root, ["src/ui/a.tsx"], "s1"), ["build-ui"]);
		assert.deepEqual(newSkills(root, ["src/ui/a.tsx"], "s1"), []);
		assert.deepEqual(look("s1"), [], "written already");
		assert.deepEqual(look("s2", ["build-ui"]), []);
		assert.deepEqual(newSkills(root, ["src/ui/a.tsx"], "s2"), []);
		assert.deepEqual(newSkills(root, ["package.json"], "s3", [], true), []);
		assert.deepEqual(newSkills(root, ["package.json"], "s3"), ["upgrade"]);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test("names a job's skill at its first command or Studio tool, once, and not for a command that only mentions it", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "skill-jobs-"));
	try {
		for (const skill of ["drive-studio", "improve-performance"]) {
			fs.mkdirSync(path.join(root, ".agents", "skills", skill), { recursive: true });
			fs.writeFileSync(path.join(root, ".agents", "skills", skill, "SKILL.md"), "");
		}
		let sessions = 0;
		const first = (command: string, tool = "Bash") =>
			jobSkills(root, { tool, command, start: root }, `s${sessions++}`).join();
		for (const command of [
			"mise run studio",
			"cd . && mise run studio lobby --show | tail -3",
			"mise run studio:restart",
			"mise run -q studio",
		])
			assert.equal(first(command), "drive-studio", command);
		for (const command of [
			"mise run cost --try 2",
			"mise run test --profile e2e/x",
			"mise run ui --profile",
			"mise x -- r-engine profile try a",
		])
			assert.equal(first(command), "improve-performance", command);
		for (const command of [
			"mise run studio:stop",
			"echo 'mise run studio'",
			"git commit -m 'Speed up r-engine profile runs'",
			"mise run test e2e",
			"mise run check",
		])
			assert.equal(first(command), "", command);
		for (const tool of ["mcp__Roblox_Studio__execute_luau", "Roblox_Studio-start_stop_play", "screen_capture"])
			assert.equal(first("", tool), "drive-studio", tool);

		const again = (read: string[] = []) =>
			jobSkills(root, { tool: "mcp__Roblox_Studio__execute_luau", command: "", start: root }, "s", read);
		assert.deepEqual(again(), ["drive-studio"]);
		assert.deepEqual(again(), []);
		forgetSkills(root, "s");
		assert.deepEqual(again(), ["drive-studio"], "after a summary");
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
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
		const loaded = (skill: string) => `Base directory for this skill: /game/.claude/skills/${skill}\n\n# Title\n`;
		const skillTool = { type: "user", message: { content: [{ type: "text", text: loaded("drive-studio") }] } };
		assert.deepEqual(read(skillTool), ["drive-studio"], "Claude Code's Skill tool");
		const kept = { attachment: { type: "invoked_skills", skills: [{ content: loaded("write-tests") }] } };
		assert.deepEqual(read(skillTool, compacted, kept), ["write-tests"], "kept after a summary");
		const gemini = { id: "1", toolCalls: [{ args: { file_path: ".agents/skills/build-ui/SKILL.md" } }] };
		assert.deepEqual(read(gemini), ["build-ui"], "Gemini CLI");
		assert.deepEqual(read(gemini, { $patch: { removeIds: ["1"] } }), [], "Gemini CLI, after a summary");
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

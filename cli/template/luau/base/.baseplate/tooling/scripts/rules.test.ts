import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { RECORD_FILE } from "../hooks/game.ts";
import {
	checkOffAdded,
	checkOffIn,
	readRules,
	rulesTurnedOff,
	stackRuleOn,
	turnedOffSinceCommit,
	underRule,
	unknownRuleErrors,
} from "./rules.ts";

/** A game folder whose record, .baseplate/project.json, holds `record`; with none it is the template itself. */
const recordWith = (record: object | undefined) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rules-"));
	fs.mkdirSync(path.join(dir, ".baseplate"));
	if (record !== undefined) fs.writeFileSync(path.join(dir, RECORD_FILE), JSON.stringify(record));
	return dir;
};

const starter = { language: "luau", addOns: { ui: "vide" } };

// Without the variables git sets in a hook, which would point these commands at the repository being committed.
const withoutGit = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));

test("readRules reads the rules turned off, and names what isn't a rule", () => {
	const { off, unknown } = readRules(recordWith({ ...starter, rules: { specs: false, stories: true, spec: false } }));
	assert.deepEqual([...off], ["specs", "e2e"], "stories turned on, specs turned off, e2e off by default");
	assert.deepEqual(unknown, ["spec"]);
	assert.match(unknownRuleErrors(unknown)[0] ?? "", /no rule "spec"\. The rules: layers, naming, startByName, specs/);
	assert.deepEqual(
		[...readRules(recordWith(starter)).off],
		["specs", "stories", "e2e"],
		"the coverage rules are off by default",
	);
	assert.deepEqual(
		[...readRules(recordWith({ ...starter, rules: { e2e: true } })).off],
		["specs", "stories"],
		"true turns one on",
	);
	assert.deepEqual(
		[...readRules(fs.mkdtempSync(path.join(os.tmpdir(), "no-record-"))).off],
		["specs", "stories", "e2e"],
	);
	assert.deepEqual([...readRules(recordWith(undefined)).off], ["specs", "stories", "e2e"], "the template itself");
	// A game from before the record moved out of package.json keeps it there.
	const legacy = fs.mkdtempSync(path.join(os.tmpdir(), "legacy-"));
	fs.writeFileSync(
		path.join(legacy, "package.json"),
		JSON.stringify({ baseplate: { ...starter, rules: { naming: false } } }),
	);
	assert.deepEqual([...readRules(legacy).off], ["specs", "stories", "e2e", "naming"], "package.json's block");
});

test("a game that isn't a starter has every convention rule off until it turns one on", () => {
	const all = ["layers", "naming", "startByName", "specs", "stories", "e2e"];
	const adopted = readRules(recordWith({ language: "luau", adopted: "tools" }));
	assert.deepEqual([...adopted.off], all);
	assert.equal(adopted.starter, false);
	assert.deepEqual(
		[...readRules(recordWith({ language: "luau", adopted: "tools", rules: { layers: true } })).off],
		all.slice(1),
	);
	assert.deepEqual([...readRules(recordWith({ language: "luau", start: "starter" })).off], ["specs", "stories", "e2e"]);
	assert.equal(readRules(recordWith(starter)).starter, true);
});

test("a stack rule runs for a game that uses the stack, and for a starter", () => {
	assert.equal(stackRuleOn("remotes", { starter: false, stack: [] }), false);
	assert.equal(stackRuleOn("remotes", { starter: false, stack: ["remo"] }), true);
	assert.equal(stackRuleOn("remotes", { starter: false, stack: ["lapis"] }), false);
	assert.equal(stackRuleOn("dataStore", { starter: false, stack: ["lapis"] }), true);
	assert.equal(stackRuleOn("dataStore", { starter: true, stack: [] }), true);
});

test("an edit that turns a rule off is found, including one that drops the starter's record", () => {
	const before = JSON.stringify({ ...starter, rules: { layers: true } });
	assert.deepEqual(rulesTurnedOff(before, before.replace('"layers":true', '"layers":false')), ["layers"]);
	assert.deepEqual(rulesTurnedOff(before, JSON.stringify({ language: "luau", rules: { layers: true } })), [
		"naming",
		"startByName",
	]);
	assert.deepEqual(rulesTurnedOff(before, before), []);
	// The block of package.json, where a game from before the record moved keeps it, reads the same.
	const legacy = JSON.stringify({ baseplate: { ...starter, rules: { layers: true } } });
	assert.deepEqual(rulesTurnedOff(legacy, before.replace('"layers":true', '"layers":false')), ["layers"]);
});

test("underRule drops a rule's errors when it is off, and names the rule when it is on", () => {
	assert.deepEqual(underRule("specs", new Set(["specs"]), ["x.luau: no spec"]), []);
	assert.match(
		underRule("specs", new Set(), ["x.luau: no spec"])[0] ?? "",
		/^x\.luau: no spec \(Rule `specs`: .*project\.json's rules/,
	);
});

test("checkOffIn reads the steps a project turns off, and only adding one counts as turning one off", () => {
	const before = JSON.stringify({ language: "luau", check: { off: { analyze: "failing when adopted" } } });
	assert.deepEqual(checkOffIn(before), { analyze: "failing when adopted" });
	assert.deepEqual(checkOffIn("{ not json"), {});
	assert.deepEqual(checkOffIn(JSON.stringify({ language: "luau", check: { off: { a: true } } })), { a: "turned off" });
	assert.deepEqual(
		checkOffIn(JSON.stringify({ baseplate: { check: { off: { a: "old" } } } })),
		{ a: "old" },
		"package.json's block",
	);
	const more = JSON.stringify({ language: "luau", check: { off: { analyze: "x", selene: "y" } } });
	assert.deepEqual(checkOffAdded(before, more), ["selene"]);
	assert.deepEqual(checkOffAdded(more, before), [], "turning a step back on is fine");
	assert.deepEqual(checkOffAdded(JSON.stringify({}), before), ["analyze"]);
});

/** A git repository holding `committed` as `file`, and `working` as the record on disk after it. */
function repoWith(committed: object | undefined, working: object, file = RECORD_FILE): string {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "since-commit-"));
	const git = (...args: string[]) =>
		spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
			cwd: dir,
			encoding: "utf8",
			env: withoutGit(),
		});
	git("init", "-q");
	fs.mkdirSync(path.join(dir, ".baseplate"));
	if (committed !== undefined) {
		fs.writeFileSync(path.join(dir, file), JSON.stringify(committed));
		git("add", file);
		git("commit", "-qm", "init");
	}
	fs.writeFileSync(path.join(dir, RECORD_FILE), JSON.stringify(working));
	return dir;
}

test("what the record turns off is judged against the last commit, whatever wrote the file", () => {
	const adopted = { language: "luau", adopted: "agents", check: { off: { analyze: "failing when adopted" } } };
	const more = { language: "luau", adopted: "agents", check: { off: { analyze: "x", place: "y" } } };
	const env = {};
	assert.deepEqual(turnedOffSinceCommit(repoWith(adopted, adopted), env).added, []);
	assert.deepEqual(turnedOffSinceCommit(repoWith(adopted, more), env).added, ["check.off.place"]);
	const dropped = { ...starter, rules: { naming: false } };
	assert.deepEqual(turnedOffSinceCommit(repoWith(starter, dropped), env).added, ["rules.naming"]);
	assert.deepEqual(turnedOffSinceCommit(repoWith(more, adopted), env).added, [], "turning one back on is fine");
	// Nothing to compare with: no commit, or a commit before Baseplate's record.
	assert.match(turnedOffSinceCommit(repoWith(undefined, more), env).note ?? "", /isn't committed yet/);
	assert.match(turnedOffSinceCommit(repoWith({ name: "x" }, more), env).note ?? "", /has no record yet/);
	// A game from before the record moved out of package.json is compared with its package.json.
	const before = { baseplate: adopted };
	assert.deepEqual(turnedOffSinceCommit(repoWith(before, more, "package.json"), env).added, ["check.off.place"]);
	assert.deepEqual(turnedOffSinceCommit(repoWith(before, adopted, "package.json"), env).added, []);
	assert.match(
		turnedOffSinceCommit(fs.mkdtempSync(path.join(os.tmpdir(), "no-git-")), env).note ?? "",
		/isn't committed yet/,
	);
	// In a commit in progress (git sets GIT_INDEX_FILE for its hooks) the index is the reference: the user's own commit of the change passes.
	const dir = repoWith(adopted, more);
	spawnSync("git", ["add", RECORD_FILE], { cwd: dir, env: withoutGit() });
	assert.deepEqual(turnedOffSinceCommit(dir, { GIT_INDEX_FILE: path.join(dir, ".git", "index") }).added, []);
	assert.deepEqual(turnedOffSinceCommit(dir, env).added, ["check.off.place"], "against HEAD, outside a commit");
});

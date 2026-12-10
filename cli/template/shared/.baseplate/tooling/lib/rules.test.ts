import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { RECORD_FILE } from "./game.ts";
import {
	checkKnownIn,
	checkKnownRaised,
	checkOffAdded,
	checkOffIn,
	knownSummary,
	readRules,
	rulesTurnedOff,
	stackRuleOn,
	turnedOffSinceCommit,
	underRule,
	unknownRuleErrors,
} from "./rules.ts";

const recordWith = (record: object | undefined) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rules-"));
	fs.mkdirSync(path.join(dir, ".baseplate"));
	if (record !== undefined) fs.writeFileSync(path.join(dir, RECORD_FILE), JSON.stringify(record));
	return dir;
};

const starter = { language: "luau", start: "starter", addOns: { ui: "vide" } };

// Without the variables git sets in a hook, which would point these commands at the repository being committed.
const withoutGit = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));

test("readRules reads the rules turned off, and names what isn't a rule", () => {
	const { off, unknown } = readRules(recordWith({ ...starter, rules: { specs: false, stories: true, spec: false } }));
	assert.deepEqual([...off], ["specs", "e2e"], "stories turned on, specs turned off, e2e off by default");
	assert.deepEqual(unknown, ["spec"]);
	assert.match(unknownRuleErrors(unknown)[0] ?? "", /no rule "spec"\. The rules: naming, startByName, specs/);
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
});

test("a game that isn't a starter has every convention rule off until it turns one on", () => {
	const all = ["naming", "startByName", "specs", "stories", "e2e"];
	const adopted = readRules(recordWith({ language: "luau", adopted: "tools" }));
	assert.deepEqual([...adopted.off], all);
	assert.equal(adopted.starter, false);
	assert.deepEqual(
		[...readRules(recordWith({ language: "luau", adopted: "tools", rules: { naming: true } })).off],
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
	const before = JSON.stringify({ ...starter, rules: { naming: true } });
	assert.deepEqual(rulesTurnedOff(before, before.replace('"naming":true', '"naming":false')), ["naming"]);
	assert.deepEqual(rulesTurnedOff(before, JSON.stringify({ language: "luau", rules: { specs: true } })), [
		"naming",
		"startByName",
	]);
	assert.deepEqual(rulesTurnedOff(before, before), []);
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
	const more = JSON.stringify({ language: "luau", check: { off: { analyze: "x", selene: "y" } } });
	assert.deepEqual(checkOffAdded(before, more), ["selene"]);
	assert.deepEqual(checkOffAdded(more, before), [], "turning a step back on is fine");
	assert.deepEqual(checkOffAdded(JSON.stringify({}), before), ["analyze"]);
});

test("checkKnownIn reads the problems a project records, and only a new file or a higher count lets more through", () => {
	const record = (known: unknown) => JSON.stringify({ language: "luau", check: { known } });
	const before = record({ analyze: { "src/a.luau": 2, "src/b.luau": 1 } });
	assert.deepEqual(checkKnownIn(before), { analyze: { "src/a.luau": 2, "src/b.luau": 1 } });
	assert.deepEqual(checkKnownIn("{ not json"), {});
	assert.deepEqual(checkKnownIn(record({ analyze: { a: "9", b: 0, c: -1, d: 1.5 }, selene: [], stylua: {} })), {});
	assert.deepEqual(checkKnownRaised(before, record({ analyze: { "src/a.luau": 1 } })), [], "lowering and removing");
	assert.deepEqual(checkKnownRaised(before, record({})), []);
	assert.deepEqual(
		checkKnownRaised(before, record({ analyze: { "src/a.luau": 3, "src/new.luau": 1 }, selene: { "src/a.luau": 1 } })),
		['analyze["src/a.luau"]', 'analyze["src/new.luau"]', 'selene["src/a.luau"]'],
	);
	assert.equal(knownSummary(checkKnownIn(before)), "analyze (3 in 2 files)");
});

function repoWith(committed: object | undefined, working: object): string {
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
		fs.writeFileSync(path.join(dir, RECORD_FILE), JSON.stringify(committed));
		git("add", RECORD_FILE);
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
	assert.match(turnedOffSinceCommit(repoWith(undefined, more), env).note ?? "", /isn't committed yet/);
	assert.match(turnedOffSinceCommit(repoWith({ name: "x" }, more), env).note ?? "", /has no record yet/);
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

test("a recorded count that is higher than the committed one fails the same way", () => {
	const known = (count: number) => ({ language: "luau", check: { known: { selene: { "src/a.luau": count } } } });
	assert.deepEqual(turnedOffSinceCommit(repoWith(known(2), known(1)), {}).added, []);
	assert.deepEqual(turnedOffSinceCommit(repoWith(known(1), known(2)), {}).added, ['check.known.selene["src/a.luau"]']);
});

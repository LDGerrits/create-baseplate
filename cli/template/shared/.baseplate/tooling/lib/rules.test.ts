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
	dataLibraryOf,
	knownSummary,
	stackRuleOn,
	turnedOffSinceCommit,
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

test("a stack rule runs for a game that uses the stack, and for a starter", () => {
	assert.equal(stackRuleOn("remotes", { starter: false, stack: [] }), false);
	assert.equal(stackRuleOn("remotes", { starter: false, stack: ["remo"] }), true);
	assert.equal(stackRuleOn("remotes", { starter: false, stack: ["lapis"] }), false);
	assert.equal(stackRuleOn("dataStore", { starter: false, stack: ["lapis"] }), true);
	assert.equal(stackRuleOn("dataStore", { starter: true, stack: [] }), true);
});

test("the dataStore rule names the data library the game has", () => {
	assert.equal(dataLibraryOf(["remo", "profilestore"]), "the game's data library (ProfileStore)");
	assert.equal(dataLibraryOf(["lapis"]), "the game's data library (Lapis)");
	assert.equal(dataLibraryOf([]), "a data library");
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

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
	checkOffAdded,
	checkOffIn,
	readRules,
	rulesTurnedOff,
	stackRuleOn,
	underRule,
	unknownRuleErrors,
} from "./rules.ts";

const packageWith = (baseplate: object | undefined) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rules-"));
	const file = path.join(dir, "package.json");
	fs.writeFileSync(file, JSON.stringify({ name: "game", ...(baseplate === undefined ? {} : { baseplate }) }));
	return file;
};

const starter = { addOns: { ui: "vide" } };

test("readRules reads the rules turned off, and names what isn't a rule", () => {
	const file = packageWith({ ...starter, rules: { specs: false, stories: true, spec: false } });
	const { off, unknown } = readRules(file);
	assert.deepEqual([...off], ["specs", "e2e"], "stories turned on, specs turned off, e2e off by default");
	assert.deepEqual(unknown, ["spec"]);
	assert.match(unknownRuleErrors(unknown)[0] ?? "", /no rule "spec"\. The rules: layers, naming, startByName, specs/);
	assert.deepEqual(
		[...readRules(packageWith(starter)).off],
		["specs", "stories", "e2e"],
		"the coverage rules are off by default",
	);
	assert.deepEqual(
		[...readRules(packageWith({ ...starter, rules: { e2e: true } })).off],
		["specs", "stories"],
		"true turns one on",
	);
	assert.deepEqual([...readRules("missing.json").off], ["specs", "stories", "e2e"]);
	assert.deepEqual([...readRules(packageWith(undefined)).off], ["specs", "stories", "e2e"], "the template itself");
});

test("a game that isn't a starter has every convention rule off until it turns one on", () => {
	const all = ["layers", "naming", "startByName", "specs", "stories", "e2e"];
	const adopted = readRules(packageWith({ adopted: "tools" }));
	assert.deepEqual([...adopted.off], all);
	assert.equal(adopted.starter, false);
	assert.deepEqual([...readRules(packageWith({ adopted: "tools", rules: { layers: true } })).off], all.slice(1));
	assert.deepEqual([...readRules(packageWith({ start: "starter" })).off], ["specs", "stories", "e2e"]);
	assert.equal(readRules(packageWith(starter)).starter, true);
});

test("a stack rule runs for a game that uses the stack, and for a starter", () => {
	assert.equal(stackRuleOn("remotes", { starter: false, stack: [] }), false);
	assert.equal(stackRuleOn("remotes", { starter: false, stack: ["remo"] }), true);
	assert.equal(stackRuleOn("remotes", { starter: false, stack: ["lapis"] }), false);
	assert.equal(stackRuleOn("dataStore", { starter: false, stack: ["lapis"] }), true);
	assert.equal(stackRuleOn("dataStore", { starter: true, stack: [] }), true);
});

test("an edit that turns a rule off is found, including one that drops the starter's record", () => {
	const before = JSON.stringify({ baseplate: { addOns: { ui: "vide" }, rules: { layers: true } } });
	assert.deepEqual(rulesTurnedOff(before, before.replace('"layers":true', '"layers":false')), ["layers"]);
	assert.deepEqual(rulesTurnedOff(before, JSON.stringify({ baseplate: { rules: { layers: true } } })), [
		"naming",
		"startByName",
	]);
	assert.deepEqual(rulesTurnedOff(before, before), []);
});

test("underRule drops a rule's errors when it is off, and names the rule when it is on", () => {
	assert.deepEqual(underRule("specs", new Set(["specs"]), ["x.luau: no spec"]), []);
	assert.match(
		underRule("specs", new Set(), ["x.luau: no spec"])[0] ?? "",
		/^x\.luau: no spec \(Rule `specs`: .*baseplate\.rules/,
	);
});

test("checkOffIn reads the steps a project turns off, and only adding one counts as turning one off", () => {
	const before = JSON.stringify({ baseplate: { check: { off: { analyze: "failing when adopted" } } } });
	assert.deepEqual(checkOffIn(before), { analyze: "failing when adopted" });
	assert.deepEqual(checkOffIn("{ not json"), {});
	assert.deepEqual(checkOffIn(JSON.stringify({ baseplate: { check: { off: { a: true } } } })), { a: "turned off" });
	const more = JSON.stringify({ baseplate: { check: { off: { analyze: "x", selene: "y" } } } });
	assert.deepEqual(checkOffAdded(before, more), ["selene"]);
	assert.deepEqual(checkOffAdded(more, before), [], "turning a step back on is fine");
	assert.deepEqual(checkOffAdded(JSON.stringify({}), before), ["analyze"]);
});

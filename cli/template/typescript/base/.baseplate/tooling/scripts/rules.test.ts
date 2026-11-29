import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { readRules, underRule, unknownRuleErrors } from "./rules.ts";

const packageWith = (baseplate: object) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rules-"));
	const file = path.join(dir, "package.json");
	fs.writeFileSync(file, JSON.stringify({ name: "game", baseplate }));
	return file;
};

test("readRules reads the rules turned off, and names what isn't a rule", () => {
	const file = packageWith({ rules: { specs: false, stories: true, spec: false } });
	const { off, unknown } = readRules(file);
	assert.deepEqual([...off], ["specs", "e2e"], "stories turned on, specs turned off, e2e off by default");
	assert.deepEqual(unknown, ["spec"]);
	assert.match(unknownRuleErrors(unknown)[0] ?? "", /no rule "spec"\. The rules: layers, naming, startByName, specs/);
	assert.deepEqual(
		[...readRules(packageWith({})).off],
		["specs", "stories", "e2e"],
		"the coverage rules are off by default",
	);
	assert.deepEqual(
		[...readRules(packageWith({ rules: { e2e: true } })).off],
		["specs", "stories"],
		"true turns one on",
	);
	assert.deepEqual([...readRules("missing.json").off], ["specs", "stories", "e2e"]);
});

test("underRule drops a rule's errors when it is off, and names the rule when it is on", () => {
	assert.deepEqual(underRule("specs", new Set(["specs"]), ["x.luau: no spec"]), []);
	assert.match(
		underRule("specs", new Set(), ["x.luau: no spec"])[0] ?? "",
		/^x\.luau: no spec \(Rule `specs`: .*baseplate\.rules/,
	);
});

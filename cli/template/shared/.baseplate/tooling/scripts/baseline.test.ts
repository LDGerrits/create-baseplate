import assert from "node:assert/strict";
import { test } from "node:test";
import { excerpt, NEVER_OFF, sortFailed, withKnown, withStepsOff } from "./baseline.ts";

test("withKnown records a step's counts by file, keeping the higher of two and the file's own layout", () => {
	const text = '{\n  "name": "x",\n  "check": { "known": { "selene": { "src/b.luau": 3 } } }\n}\n';
	const out = withKnown(text, "selene", { "src/b.luau": 1, "src/a.luau": 2 });
	assert.match(out, /^\{\n {2}"name": "x",/);
	assert.equal(JSON.stringify(JSON.parse(out).check.known), '{"selene":{"src/a.luau":2,"src/b.luau":3}}');
	assert.deepEqual(JSON.parse(withKnown(out, "selene", undefined)).check.known, {});
});

test("a failing step is counted by file when it can be, and turned off whole when it can't", () => {
	const files = { "src/a.luau": 1 };
	const failed = [
		{ name: "analyze", output: "", files },
		{ name: "place", output: "" },
		{ name: "compile", output: "", files },
	];
	const sorted = sortFailed(failed, {}, new Set());
	assert.deepEqual(
		[sorted.count, sorted.turnOff, sorted.stuck].map((steps) => steps.map((step) => step.name)),
		[["analyze"], ["place"], ["compile"]],
	);
});

test("problems beyond an earlier baseline's stay failing, rather than being recorded or turning the step off", () => {
	const known = { analyze: { "src/a.luau": 1 }, selene: { "src/a.luau": 1 } };
	const failed = [
		{ name: "analyze", output: "", files: { "src/new.luau": 1 } },
		{ name: "selene", output: "crashed" },
	];
	assert.deepEqual(sortFailed(failed, known, new Set()).stuck, failed);
	const thisRun = sortFailed(failed, known, new Set(["analyze", "selene"]));
	assert.deepEqual([thisRun.count, thisRun.turnOff], [[failed[0]], [failed[1]]]);
});

test("withStepsOff records the steps with their reason, in the file's own indentation, and keeps what was there", () => {
	const text = '{\n  "name": "x",\n  "version": "1",\n  "check": { "off": { "analyze": "mine" } }\n}\n';
	const out = withStepsOff(text, ["analyze", "selene"]);
	assert.match(out, /^\{\n {2}"name": "x",/);
	assert.deepEqual(JSON.parse(out), {
		name: "x",
		version: "1",
		check: { off: { analyze: "mine", selene: "failing when adopted" } },
	});
	assert.deepEqual(JSON.parse(withStepsOff('{"name":"x"}', ["place"])).check.off, { place: "failing when adopted" });
});

test("a step that can't be turned off fails the check until it passes, and its output is reported without colors", () => {
	assert.ok(NEVER_OFF.has("compile"), "compile makes what the later steps check");
	assert.equal(
		excerpt("\u001b[96msrc/a.ts\u001b[0m:3:7 - \u001b[91merror\u001b[0m TS2322: no\n"),
		"src/a.ts:3:7 - error TS2322: no",
	);
	const long = Array.from({ length: 20 }, (_, i) => `line ${i}`).join("\n");
	assert.match(excerpt(long, 3), /^line 0\nline 1\nline 2\n… 17 more lines/);
});

test("withStepsOff keeps a one-line file on one line, and its line endings", () => {
	const one = withStepsOff('{"name":"x","scripts":{"b":"echo"}}\n', ["place"]);
	assert.equal(one.trimEnd().split("\n").length, 1);
	assert.equal(withStepsOff('{"name":"x"}', ["place"]).endsWith("\n"), false, "no newline added where there was none");
	assert.ok(withStepsOff('{\r\n  "name": "x"\r\n}\r\n', ["place"]).includes('\r\n  "name"'));
});

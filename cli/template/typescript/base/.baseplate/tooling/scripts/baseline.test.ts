import assert from "node:assert/strict";
import { test } from "node:test";
import { NEVER_OFF, sectionOf, withStepsOff } from "./baseline.ts";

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
	// A game from before the record moved out of package.json keeps it in the file's `baseplate` block.
	const legacy = withStepsOff('{"name":"x","baseplate":{"version":"1"}}', ["place"]);
	assert.deepEqual(JSON.parse(legacy).baseplate, { version: "1", check: { off: { place: "failing when adopted" } } });
});

test("a step that can't be turned off fails the check until it passes, and its output is reported without colors", () => {
	assert.ok(NEVER_OFF.has("compile"), "compile makes what the later steps check");
	const output = [
		"✗ compile (1.0s): mise run --quiet --skip-deps compile",
		"\u001b[96msrc/a.ts\u001b[0m:3:7 - \u001b[91merror\u001b[0m TS2322: no",
		"",
		"✗ ci failed in 1.0s: compile (not run: place)",
	].join("\n");
	assert.equal(sectionOf(output, "compile"), "src/a.ts:3:7 - error TS2322: no");
	assert.equal(sectionOf(output, "place"), "");
	const long = ["✗ compile (1s): x", ...Array.from({ length: 20 }, (_, i) => `line ${i}`), "✗ ci failed"].join("\n");
	assert.match(sectionOf(long, "compile", 3), /^line 0\nline 1\nline 2\n… 17 more lines/);
});

test("withStepsOff keeps a one-line file on one line, and its line endings", () => {
	const one = withStepsOff('{"name":"x","scripts":{"b":"echo"}}\n', ["place"]);
	assert.equal(one.trimEnd().split("\n").length, 1);
	assert.equal(withStepsOff('{"name":"x"}', ["place"]).endsWith("\n"), false, "no newline added where there was none");
	assert.ok(withStepsOff('{\r\n  "name": "x"\r\n}\r\n', ["place"]).includes('\r\n  "name"'));
});

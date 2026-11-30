import assert from "node:assert/strict";
import { test } from "node:test";
import { withStepsOff } from "./baseline.ts";

test("withStepsOff records the steps with their reason, in the file's own indentation, and keeps what was there", () => {
	const text = '{\n  "name": "x",\n  "baseplate": { "version": "1", "check": { "off": { "analyze": "mine" } } }\n}\n';
	const out = withStepsOff(text, ["analyze", "selene"]);
	assert.match(out, /^\{\n {2}"name": "x",/);
	assert.deepEqual(JSON.parse(out).baseplate, {
		version: "1",
		check: { off: { analyze: "mine", selene: "failing when adopted" } },
	});
	assert.deepEqual(JSON.parse(withStepsOff('{"name":"x"}', ["place"])).baseplate.check.off, {
		place: "failing when adopted",
	});
});

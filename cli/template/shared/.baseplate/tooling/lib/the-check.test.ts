import assert from "node:assert/strict";
import test from "node:test";
import { checkCommands } from "./the-check.ts";

test("the hooks run Baseplate's check, and a game's own task after it", () => {
	assert.deepEqual(checkCommands("check", false), [
		["mise", "exec", "--", "node", ".baseplate/tooling/scripts/check.ts"],
	]);
	const both = checkCommands("ci", true);
	assert.equal(both[0]?.at(-1), "--ci");
	assert.deepEqual(both[1], ["mise", "run", "--quiet", "ci"]);
});

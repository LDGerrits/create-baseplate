import assert from "node:assert/strict";
import { test } from "node:test";
import { settleChoices } from "../src/domain/add-ons/questions.ts";

test("settleChoices fills each question's default", () => {
	assert.deepEqual(settleChoices({}), { choices: { places: "single", managed: "full" } });
});

test("settleChoices takes the game's shape", () => {
	const settled = settleChoices({ places: "multi", managed: "partial" });
	assert.deepEqual(settled, { choices: { places: "multi", managed: "partial" } });
});

test("settleChoices refuses a choice or a question the game doesn't have", () => {
	assert.deepEqual(settleChoices({ places: "many" }), {
		problem: "--places many isn't a choice: --places takes single, multi.",
	});
	assert.deepEqual(settleChoices({ state: "charm" }), {
		problem: "--state charm isn't a choice: --state isn't a question.",
	});
});

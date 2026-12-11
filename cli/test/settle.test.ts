import assert from "node:assert/strict";
import { test } from "node:test";
import { settleChoices } from "../src/domain/add-ons/questions.ts";

test("settleChoices fills each question's default", () => {
	assert.deepEqual(settleChoices("luau", {}), {
		choices: { ui: "vide", places: "single", managed: "full", state: "charm", data: "profilestore" },
	});
	assert.deepEqual(settleChoices("typescript", {}), {
		choices: { ui: "react", places: "single", managed: "full", state: "reflex", data: "lapis" },
	});
});

test("settleChoices takes the game's shape", () => {
	const settled = settleChoices("luau", { places: "multi", managed: "partial" });
	assert.ok("choices" in settled);
	assert.equal(settled.choices.places, "multi");
	assert.equal(settled.choices.managed, "partial");
});

test("settleChoices refuses a library the game's template doesn't have", () => {
	assert.deepEqual(settleChoices("luau", { state: "reflex" }), {
		problem: "--state reflex isn't a Luau choice: a Luau game takes charm.",
	});
});

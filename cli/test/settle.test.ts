import assert from "node:assert/strict";
import { test } from "node:test";
import { settleChoices } from "../src/domain/add-ons/questions.ts";

test("settleChoices fills each question's default", () => {
	assert.deepEqual(settleChoices("luau", {}), {
		choices: {
			ui: "vide",
			places: "single",
			layout: "rojo",
			managed: "partial",
			state: "charm",
			data: "profilestore",
			components: "observers",
			assets: "none",
		},
	});
	assert.equal(
		(settleChoices("luau", { managed: "full" }) as { choices: { assets: string } }).choices.assets,
		"asphalt",
	);
});

test("settleChoices lays several places out by feature, and refuses Rojo's layout for them", () => {
	for (const language of ["luau", "typescript"] as const) {
		const settled = settleChoices(language, { places: "multi" });
		assert.ok("choices" in settled && settled.choices.layout === "rogen", language);
		assert.match(
			JSON.stringify(settleChoices(language, { places: "multi", layout: "rojo" })),
			/--layout rojo can't have several places/,
		);
		assert.ok("choices" in settleChoices(language, { places: "single", layout: "rogen" }));
	}
});

test("settleChoices takes a default that fits the given choices", () => {
	const settled = settleChoices("typescript", { ui: "vide" });
	assert.ok("choices" in settled);
	assert.notEqual(settled.choices.state, "reflex");
});

test("settleChoices refuses a choice the language doesn't have", () => {
	assert.deepEqual(settleChoices("luau", { components: "flamework" }), {
		problem: "--components flamework isn't a Luau choice: a Luau game takes observers, jecs, none.",
	});
});

test("settleChoices refuses choices that can't go together", () => {
	const settled = settleChoices("typescript", { ui: "vide", state: "reflex" });
	assert.ok("problem" in settled);
	assert.match(settled.problem, /Reflex/);
});

test("settleChoices offers Reflex in a Luau game with React, and refuses it with Vide", () => {
	const settled = settleChoices("luau", { ui: "react", state: "reflex" });
	assert.ok("choices" in settled && settled.choices.state === "reflex");
	assert.match(JSON.stringify(settleChoices("luau", { ui: "vide", state: "reflex" })), /Reflex has no Vide binding/);
});

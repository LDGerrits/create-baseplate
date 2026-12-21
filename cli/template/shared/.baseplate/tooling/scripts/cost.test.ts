import assert from "node:assert/strict";
import test from "node:test";
import { type Analysis, costArgs, report, trialFor, trialReport } from "./cost.ts";

const work = (ms: number) => ({ ms, draws: ms * 100, triangles: ms * 1000 });

const finding = (title: string, meanMs: number) => ({
	title,
	saving: { meanMs, worstView: "dense2-N" },
	look: "none" as const,
	edit: { op: title },
});

const analysis = (findings: Analysis["findings"], mean = 2): Analysis => ({
	mean: { ...work(mean), parts: 10 },
	worst: { view: "dense1-W", work: work(4) },
	topInstances: [{ id: "Workspace.Town", class: "Model", mean: work(1) }],
	findings,
	budget: { limits: { draws: 600, triangles: 800_000, ms: 10 }, viewsOver: 1, views: 12 },
});

test("the first run picks its views, a later one looks from the last run's, and a trial from a few of them", () => {
	assert.equal(costArgs("p.rbxl", "out", undefined).join(" ").includes("--sweep 3"), true);
	const again = costArgs("p.rbxl", "out", "build/cost").join(" ");
	assert.match(again, /--camera-from build\/cost/);
	assert.doesNotMatch(again, /--sweep|--edits/);
	const trial = costArgs("p.rbxl", "out", "build/cost", { edits: "e.json", views: ["a", "b"] }).join(" ");
	assert.match(trial, /--views a,b .*--edits e\.json --look/);
});

test("the report names what costs most, numbers what would cut it and leaves out what is noise", () => {
	const text = report(analysis([finding("Merge the fences", 0.5), finding("Nothing much", 0.001)]), analysis([], 3));
	assert.match(text, /on average {2}2\.00 ms, 200 draw calls, 2000 triangles/);
	assert.match(text, /last time {3}3\.00 ms/);
	assert.match(text, /1 of 12 views are over/);
	assert.match(text, /1\.00 ms {2}Workspace\.Town \(Model\)/);
	assert.match(text, /1\. saves 0\.50 ms, looks the same: Merge the fences/);
	assert.doesNotMatch(text, /Nothing much/);
	assert.match(report(analysis([]), undefined), /found nothing that would cut it/);
});

test("a trial takes a finding by its number, in the view it saves most in and the map's worst, or a file of edits", () => {
	const last = analysis([finding("first", 1), finding("second", 0.5)]);
	assert.deepEqual(trialFor("2", last), {
		edits: { schema: "r-object-edits/1", trials: [{ name: "try", edits: [{ op: "second" }] }] },
		views: ["dense2-N", "dense1-W"],
	});
	assert.deepEqual(trialFor("edits.json", last), { edits: "edits.json", views: ["dense1-W"] });
	assert.throws(() => trialFor("3", last), /no finding 3/);
	assert.throws(() => trialFor("0", last), /no finding 0/);
});

test("a trial's report gives both costs and how much the picture changed, with the pictures to open", () => {
	const mean = { before: work(2), after: work(1) };
	const text = trialReport({ mean, worstLook: { view: "dense1-W", changed: 0.525 } }, ["look/a.png"]);
	assert.match(text, /before {2}2\.00 ms[\s\S]*after {3}1\.00 ms/);
	assert.match(text, /changes by 52\.5 % where it changes most \(dense1-W\)/);
	assert.match(text, /look\/a\.png/);
	assert.doesNotMatch(trialReport({ mean }, []), /picture/);
});

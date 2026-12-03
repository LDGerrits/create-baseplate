import assert from "node:assert/strict";
import test from "node:test";
import { classCounts, countChange, valueChanges } from "./world-changes.ts";

const MODEL = `# rbx-merge — binary model (.rbxm)
DataModel

  Model "Tower"
    WorldPivotData = OptionalCFrame(nil)

    Part "Base"
      Anchored = Bool(true)

    Part "Top \\"A\\""
      Attributes
        Kind = "roof"
`;

test("classCounts counts a model's instances by class, not its properties or attributes", () => {
	assert.deepEqual(
		[...classCounts(MODEL)],
		[
			["Model", 1],
			["Part", 2],
		],
	);
});

test("countChange lists what was added and removed, by class", () => {
	const before = new Map([
		["Part", 2],
		["Model", 1],
	]);
	const after = new Map([
		["Part", 5],
		["MeshPart", 1],
	]);
	assert.equal(countChange(before, after), "+1 MeshPart, -1 Model, +3 Part");
	assert.equal(countChange(before, new Map(before)), "");
});

test("valueChanges names each value a project file changed, with a typed value as one", () => {
	const before = {
		name: "lighting",
		tree: { $className: "Lighting", $properties: { ClockTime: 14.5, Mode: { Enum: 0 } } },
	};
	const after = {
		name: "lighting",
		tree: { $className: "Lighting", $properties: { ClockTime: 17, Mode: { Enum: 2 }, Brightness: 3 } },
	};
	assert.deepEqual(valueChanges(before, after), [
		"Brightness = 3",
		"ClockTime 14.5 → 17",
		'Mode {"Enum":0} → {"Enum":2}',
	]);
	assert.deepEqual(valueChanges(undefined, { properties: { Density: 0.3 } }), ["Density = 0.3"]);
});

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { shortFloat, tidyJson, tidyWorld } from "./world-tidy.ts";

test("shortFloat writes a 32-bit float as typed, and leaves other numbers alone", () => {
	assert.equal(shortFloat(0.6000000238418579), 0.6);
	assert.equal(shortFloat(17.600000381469727), 17.6);
	assert.equal(shortFloat(0.27450981736183167), 0.27450982);
	assert.equal(Math.fround(shortFloat(0.27450981736183167)), 0.27450981736183167);
	assert.equal(shortFloat(2), 2);
	assert.equal(shortFloat(0.1), 0.1, "a 64-bit number that isn't a 32-bit float is kept");
	assert.equal(shortFloat(0.123456789012), 0.123456789012);
});

test("tidyJson drops ignored properties and a TimeOfDay that repeats ClockTime, wherever properties are", () => {
	const ignored = new Set(["SerializedOverrides"]);
	assert.deepEqual(
		tidyJson(
			{
				tree: {
					$properties: {
						ClockTime: 17.600000381469727,
						TimeOfDay: "17:36:00",
						SerializedOverrides: { BinaryString: "" },
					},
					Sky: { $properties: { TimeOfDay: "12:00:00" } },
				},
			},
			ignored,
		),
		{ tree: { $properties: { ClockTime: 17.6 }, Sky: { $properties: { TimeOfDay: "12:00:00" } } } },
	);
	assert.deepEqual(
		tidyJson({ $properties: { ClockTime: 14, TimeOfDay: "14:30:00" } }, ignored),
		{ $properties: { ClockTime: 14.5 } },
		"Studio saves the time as TimeOfDay, so a stale ClockTime beside it gives way",
	);
	assert.deepEqual(tidyJson({ $properties: { TimeOfDay: "14:30:00", ClockTime: 14 } }, ignored), {
		$properties: { ClockTime: 14.5 },
	});
	assert.deepEqual(tidyJson({ className: "Atmosphere", properties: { Density: 0.27000001072883606 } }, ignored), {
		className: "Atmosphere",
		properties: { Density: 0.27 },
	});
});

test("tidyJson drops an empty shared string, which Studio's own save writes and forge's doesn't", () => {
	assert.deepEqual(
		tidyJson({ $properties: { Gravity: 196, SlimNormalizationData: { SharedString: "" } } }, new Set()),
		{ $properties: { Gravity: 196 } },
	);
});

test("tidyJson drops what Rojo wrote as null, an infinite number, since Rojo can't read it back", () => {
	const none = new Set<string>();
	assert.deepEqual(
		tidyJson({ className: "Sound", properties: { Volume: 1, Attributes: { Limit: { Float64: null } } } }, none),
		{ className: "Sound", properties: { Volume: 1 } },
	);
	assert.deepEqual(tidyJson({ attributes: { Limit: { Float64: null }, Speed: 4 } }, none), {
		attributes: { Speed: 4 },
	});
	assert.deepEqual(tidyJson({ $attributes: { Limit: null } }, none), { $attributes: {} });
});

test("tidyWorld rewrites only the files that change, with the world's own ignore list", () => {
	const world = fs.mkdtempSync(path.join(os.tmpdir(), "world-tidy-"));
	try {
		const rules = { syncbackRules: { ignoreProperties: { Instance: ["ExplorerIconContent"] } }, tree: {} };
		fs.writeFileSync(path.join(world, "default.project.json"), `${JSON.stringify(rules, null, "\t")}\n`);
		fs.mkdirSync(path.join(world, "Lighting"));
		const atmosphere = path.join(world, "Lighting", "Atmosphere.model.json");
		fs.writeFileSync(atmosphere, JSON.stringify({ properties: { Haze: 1.0, Glare: 0.4000000059604645 } }));
		const workspace = path.join(world, "workspace.project.json");
		fs.writeFileSync(
			workspace,
			JSON.stringify({ tree: { $properties: { ExplorerIconContent: { Content: "None" } } } }),
		);
		const before = fs.statSync(path.join(world, "default.project.json")).mtimeMs;

		tidyWorld(world);
		assert.deepEqual(JSON.parse(fs.readFileSync(atmosphere, "utf8")), { properties: { Haze: 1, Glare: 0.4 } });
		assert.deepEqual(JSON.parse(fs.readFileSync(workspace, "utf8")), { tree: { $properties: {} } });
		assert.equal(fs.statSync(path.join(world, "default.project.json")).mtimeMs, before);
	} finally {
		fs.rmSync(world, { recursive: true, force: true });
	}
});

test("a file that only syncback's notation changed goes back to how it was, and one with a new value doesn't", () => {
	const world = fs.mkdtempSync(path.join(os.tmpdir(), "world-tidy-"));
	try {
		const shop = path.join(world, "Shop.model.json");
		const turned = {
			orientation: [
				[1, 0, 0],
				[0, 1, 0],
				[0, 0, 1],
			],
			position: [0, -2.5, 3],
		};
		const had = `{ "properties": ${JSON.stringify({ Tags: { Tags: ["Stall"] }, CFrame: { CFrame: turned }, SlimNormalizationData: { SharedString: "" } })}, "className": "Part" , "size": 512.0}`;
		const wrote = (tags: string[], more: object = {}) => ({
			className: "Part",
			properties: { CFrame: [0, -2.5, 3, 1, 0, 0, 0, 1, 0, 0, 0, 1], Tags: tags, ...more },
			size: 512,
		});
		const after = (value: object, before = had) => {
			fs.writeFileSync(shop, JSON.stringify(value));
			tidyWorld(world, new Set(), { [shop]: before });
			return fs.readFileSync(shop, "utf8");
		};
		assert.equal(after(wrote(["Stall"])), had);
		const model = '{"className":"Model"}';
		assert.equal(after({ className: "Model", properties: {} }, model), model);
		assert.deepEqual(JSON.parse(after(wrote(["Kiosk"]))), wrote(["Kiosk"]));
		assert.notEqual(after(wrote(["Stall"], { Anchored: true })), had);
		const attributes = (type: string) => ({ attributes: { Speed: { [type]: 4 } } });
		assert.deepEqual(
			JSON.parse(after(attributes("Float32"), JSON.stringify(attributes("Float64")))),
			attributes("Float32"),
		);
	} finally {
		fs.rmSync(world, { recursive: true, force: true });
	}
});

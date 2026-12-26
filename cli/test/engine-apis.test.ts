import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { deprecated, type EngineClass, readOnly, replacement } from "../../scripts/engine-apis.ts";
import { luauFilesIn, setsReadOnly } from "../template/luau/base/.baseplate/tooling/lib/read-only.ts";

const property = (Name: string, Read: string, Write: string, Tags: unknown[] = []) => ({
	Name,
	MemberType: "Property",
	Security: { Read, Write },
	Tags,
});

test("a property is read-only when a game's script can read it and not set it", () => {
	const classes: EngineClass[] = [
		{
			Name: "MeshPart",
			Members: [
				property("MeshId", "None", "NotAccessibleSecurity"),
				property("Mass", "None", "None", ["ReadOnly"]),
				property("Color", "None", "None"),
				property("Hidden", "PluginSecurity", "PluginSecurity"),
				property("Stored", "None", "RobloxSecurity", ["NotScriptable"]),
				{ Name: "GetMass", MemberType: "Function", Security: "None" },
			],
		},
		{ Name: "Folder", Members: [] },
	];
	assert.deepEqual([...readOnly(classes)], [["MeshPart", ["MeshId", "Mass"]]]);
});

test("a deprecated class counts only when a script can create it", () => {
	const classes: EngineClass[] = [
		{ Name: "BodyVelocity", Members: [], Tags: ["Deprecated"] },
		{ Name: "BodyMover", Members: [], Tags: ["Deprecated", "NotCreatable"] },
		{ Name: "Part", Members: [] },
	];
	assert.deepEqual(deprecated(classes), ["BodyVelocity"]);
});

test("the replacement is the first class the page names that isn't deprecated too", () => {
	const page = [
		"name: BodyVelocity",
		"deprecation_message: |",
		"  Like `Class.BodyForce`, this is replaced by `Class.LinearVelocity`.",
		"",
		"  See also `Class.VectorForce`.",
		"tags:",
		"  - `Class.Part`",
	].join("\n");
	assert.equal(replacement(page, ["BodyVelocity", "BodyForce"]), "LinearVelocity");
	assert.equal(replacement("name: Part\ndeprecation_message: ''\ntags: `Class.Part`", []), "");
});

test("the starter's code never needs the second type check", () => {
	const src = path.resolve(import.meta.dirname, "../template/luau/base/src");
	assert.deepEqual(
		luauFilesIn([src]).filter((file) => setsReadOnly(fs.readFileSync(file, "utf8"))),
		[],
	);
});

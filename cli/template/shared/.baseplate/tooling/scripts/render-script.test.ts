import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { builtAt, drawArgs, harnessOf, momentsOf, readAsked, saidOf, startOf } from "./render-script.ts";

test("readAsked reads the flags, and says which one is wrong", () => {
	assert.deepEqual(readAsked({}), { moments: undefined, seconds: 1, view: undefined });
	assert.deepEqual(readAsked({ moments: "6", seconds: "0.5", view: "front" }), {
		moments: 6,
		seconds: 0.5,
		view: "front",
	});
	assert.match(String(readAsked({ moments: "1" })), /--moments .*"1"/);
	assert.match(String(readAsked({ moments: "many" })), /--moments .*"many"/);
	assert.match(String(readAsked({ seconds: "0" })), /--seconds .*"0"/);
	assert.match(String(readAsked({ view: "behind" })), /--view .*back.*"behind"/);
});

test("the moments run from the start to the end", () => {
	assert.deepEqual(momentsOf(5, 2), [0, 0.5, 1, 1.5, 2]);
	assert.deepEqual(momentsOf(4, 1), [0, 0.333, 0.667, 1]);
});

test("a still is drawn from four sides at the end, a movement from one side at its moments", () => {
	const still = drawArgs("out", { moments: undefined, seconds: 2, view: undefined }, ["--lighting-from", "game.rbxl"]);
	assert.ok(still.includes("--lighting-from"));
	assert.equal(still[0], "render");
	assert.equal(still[still.indexOf("--time") + 1], "2");
	assert.equal(still[still.indexOf("--views") + 1], "iso,front,right,top");
	const moving = drawArgs("out", { moments: 3, seconds: 1, view: "top" }, []);
	assert.deepEqual(moving.slice(0, 2), ["video", path.join("out", "scene.rbxm")]);
	assert.equal(moving[moving.indexOf("--times") + 1], "0,0.5,1");
	assert.equal(moving[moving.indexOf("--view") + 1], "top");
});

test("a script that waited is pictured from when it was done, with the map gone", () => {
	const hi = { kind: "print", message: "hi" };
	const built = { kind: "print", message: "__built__ 0.1" };
	assert.equal(builtAt([hi, built]), 0.1);
	assert.equal(builtAt([hi]), undefined);
	assert.equal(startOf(0), 0);
	assert.equal(startOf(0.1), 0.117);
	assert.deepEqual(momentsOf(3, 1, 0.117), [0.117, 0.617, 1.117]);
	const still = drawArgs("out", { moments: undefined, seconds: 1, view: undefined }, [], 0.117);
	assert.equal(still[still.indexOf("--time") + 1], "1.117");
	assert.equal(saidOf([built, hi], "look.luau"), "hi");
});

test("the script keeps its own line numbers", () => {
	assert.equal(harnessOf("--!strict\nerror('here')").split("\n")[1], "error('here')");
});

test("saidOf keeps what the script printed and its errors, by its own name", () => {
	const output = [
		{ kind: "print", message: "built 5" },
		{
			kind: "error",
			message: "ReplicatedStorage.RInterfaceFixtures.script:3: attempt to index nil with 'z'",
			trace: "ReplicatedStorage.RInterfaceFixtures.script:3\nr-interface.prelude:671 function Require\n",
		},
		{ kind: "error", message: "Requested module experienced an error while loading" },
	];
	assert.equal(
		saidOf(output, "build/look.luau"),
		"built 5\n[error] build/look.luau:3: attempt to index nil with 'z'\nbuild/look.luau:3",
	);
});

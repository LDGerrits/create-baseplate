import assert from "node:assert/strict";
import { test } from "node:test";
import { divided, e2eSelected, enginesFor, inParts, jestPathPattern, noMatch, parseTestArgs } from "./test-filter.ts";

test("a spec's file path finds it where the project file puts it", () => {
	const specs: [string, string][] = [
		["ServerScriptService.shop.Payout.spec", "src/shop/server/Payout.spec.luau"],
		["ReplicatedStorage.shop.price-of.spec", "src/shop/shared/price-of.spec.ts"],
	];
	const finds = (pattern: string, at: string) => new RegExp(jestPathPattern(pattern, specs)).test(at);
	assert.equal(finds("src/shop/server/Payout.spec.luau", "ServerScriptService/shop/Payout.spec"), true);
	assert.equal(finds("src/shop/server", "ReplicatedStorage/shop/price-of.spec"), false);
	assert.equal(finds("src/shop", "shop/price-of.spec"), true);
	assert.equal(jestPathPattern("quests", specs), "quests");
});

test("takes no filter when given nothing", () => {
	assert.deepEqual(parseTestArgs([]), {});
});

test("reads the project file, a path pattern per positional argument and a name pattern", () => {
	assert.deepEqual(parseTestArgs(["place.project.json", "shop", "quests", "-t", "refuses"]), {
		project: "place.project.json",
		testPathPattern: "shop|quests",
		testNamePattern: "refuses",
	});
	assert.deepEqual(parseTestArgs(["--testPathPattern", "shop", "--testNamePattern=adds"]), {
		testPathPattern: "shop",
		testNamePattern: "adds",
	});
});

test("reads --engine-specs, with a path pattern to pick some", () => {
	assert.deepEqual(parseTestArgs(["--engine-specs"]), { engineSpecs: true });
	assert.deepEqual(parseTestArgs(["--engine-specs", "shop"]), { engineSpecs: true, testPathPattern: "shop" });
});

test("reads --profile, which only end-to-end tests take", () => {
	assert.deepEqual(parseTestArgs(["--profile", "coins"]), { profile: true, testPathPattern: "coins" });
	assert.throws(() => parseTestArgs(["--profile", "-t", "adds"]), /pick one by its path/);
	assert.throws(() => parseTestArgs(["--profile", "--engine-specs"]), /pick one by its path/);
});

test("refuses an option it doesn't know, so a typo doesn't run everything", () => {
	assert.throws(() => parseTestArgs(["--only", "shop"]), /Unknown option --only/);
	assert.throws(() => parseTestArgs(["-t"]), /needs a value/);
	assert.deepEqual(parseTestArgs(["--verbose", "shop"]), { testPathPattern: "shop" });
});

test("runs every end-to-end test without a filter, those whose path matches a path pattern, and none for a name pattern alone", () => {
	assert.equal(e2eSelected("tests/e2e/shop.luau", {}), true);
	assert.equal(e2eSelected("tests/e2e/shop.luau", { testPathPattern: "shop|quests" }), true);
	assert.equal(e2eSelected("tests/e2e/shop.luau", { testPathPattern: "quests" }), false);
	assert.equal(e2eSelected("tests/e2e/shop.luau", { testNamePattern: "adds" }), false);
	assert.equal(e2eSelected("tests/e2e/shop.luau", { testPathPattern: "shop", testNamePattern: "adds" }), false);
});

test("each spec runs in one engine, and one that isn't known in the first", () => {
	const specs = Array.from({ length: 50 }, (_, at) => `ReplicatedStorage.shared.f${at}.a+b.spec`);
	const parts = inParts(divided(specs, 3, new Map()));
	const runs = (at: string) =>
		parts.filter(
			({ testPathPattern, leaveOut = [] }) =>
				(testPathPattern === undefined || new RegExp(testPathPattern).test(at)) &&
				!leaveOut.some((pattern) => new RegExp(pattern).test(at)),
		).length;
	for (const spec of specs) assert.equal(runs(spec), 1, spec);
	assert.equal(runs("ReplicatedStorage.shared.other.spec"), 1);
	const [rest] = inParts([specs.slice(1)], specs.slice(0, 1));
	assert.equal(rest?.leaveOut?.length, 1);
	assert.match(specs[0] ?? "", new RegExp(rest?.leaveOut?.[0] ?? "-"));
});

const named = (many: number) => Array.from({ length: many }, (_, at) => `ReplicatedStorage.s${at}.spec`);

test("a few specs share one engine, and a small machine runs all in one", () => {
	const none = new Map();
	assert.equal(enginesFor(named(12), none, 10, false), 1);
	assert.equal(enginesFor(named(81), none, 10, false), 3);
	assert.equal(enginesFor(named(81), none, 4, false), 1);
	assert.equal(enginesFor(named(81), none, 4, true), 2);
	assert.equal(enginesFor(named(500), none, 32, false), 4);
	assert.equal(enginesFor([], none, 32, false), 1);
});

test("once their work is known, that says how many engines the specs get", () => {
	const [a = "", b = "", c = ""] = named(3);
	const engines = (work: [string, number][], specs = named(3)) => enginesFor(specs, new Map(work), 32, false);
	assert.equal(
		engines([
			[a, 0.1],
			[b, 0.1],
			[c, 0.1],
		]),
		1,
	);
	assert.equal(
		engines([
			[a, 1],
			[b, 1],
			[c, 1],
		]),
		3,
	);
	assert.equal(
		engines([
			[a, 2],
			[b, 0.1],
			[c, 0.1],
		]),
		2,
		"a third would wait for the first",
	);
	assert.equal(engines([[a, 1]]), 3, "one that is new counts as the average");
	assert.equal(
		engines(
			named(100).map((spec) => [spec, 0.004]),
			named(100),
		),
		1,
	);
});

test("the specs are divided by their work, whatever their names", () => {
	const specs = named(6);
	const work = new Map(specs.map((spec, at) => [spec, [3, 1, 1, 3, 1, 1][at] ?? 0]));
	const sums = divided(specs, 2, work).map((group) => group.reduce((sum, spec) => sum + (work.get(spec) ?? 0), 0));
	assert.deepEqual(sums, [5, 5]);
	assert.deepEqual(divided([...specs].reverse(), 2, work), divided(specs, 2, work));
	assert.deepEqual(
		divided([...specs, "new.spec"], 2, work)
			.flat()
			.sort(),
		[...specs, "new.spec"].sort(),
	);
});

test("a filter that matches nothing gets the nearest paths, or what -t looks at", () => {
	const paths = ["src/pets/client/petBox.spec.ts", "src/shop/client/Stall.spec.ts", "tests/e2e/pets.luau"];
	const near = (testPathPattern: string) => /The nearest: (.*?)\. /.exec(noMatch({ testPathPattern }, paths, 0))?.[1];
	assert.equal(near("pets/client/box"), "src/pets/client/petBox.spec.ts, tests/e2e/pets.luau");
	assert.equal(near("shop-stall.spec"), "src/shop/client/Stall.spec.ts");
	assert.match(
		noMatch({ testPathPattern: "src/client/camera" }, paths, 0),
		/`src\/client\/camera`\. None has a word of it/,
	);
	const many = Array.from({ length: 8 }, (_, at) => `src/pets/${at}x.spec.ts`);
	assert.match(noMatch({ testPathPattern: "pets/nope" }, many, 0), /4x\.spec\.ts, and 3 more\./);
	assert.match(noMatch({ testNamePattern: "adds" }, paths, 2), /name matches `adds`, in 2 spec files/);
	assert.match(noMatch({ testPathPattern: "x", testNamePattern: "adds" }, paths, 0), /path that matches `x`/);
});

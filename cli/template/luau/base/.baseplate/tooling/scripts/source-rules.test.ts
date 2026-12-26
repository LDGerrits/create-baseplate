import assert from "node:assert/strict";
import { test } from "node:test";
import { dataStoreErrors, deprecatedErrors, duplicateErrors, silencedErrors } from "./source-rules.ts";

test("a selene allow and an any cast say why", () => {
	const source = [
		"-- selene: allow(global_usage) -- _G is how the test runner hands it over",
		"-- selene: allow(global_usage)",
		"local mock = Mock.new() :: any -- the mock doesn't match DataStoreService's type",
		"local x = y :: any",
		"-- a comment that mentions :: any",
	].join("\n");
	assert.deepEqual(
		silencedErrors("A.luau", source).map((error) => error.split(":").slice(0, 2).join(":")),
		["A.luau:2", "A.luau:4"],
	);
});

test("player data goes through a data library, unless the line above says why not", () => {
	const source = [
		'local DataStoreService = game:GetService("DataStoreService")',
		"-- datastore: a leaderboard's ordered store",
		'local Ordered = game:GetService("DataStoreService")',
	].join("\n");
	assert.deepEqual(
		dataStoreErrors("A.luau", source).map((error) => error.split(":").slice(0, 2).join(":")),
		["A.luau:1"],
	);
	assert.match(
		dataStoreErrors("A.luau", source, "the game's data library (ProfileStore)")[0] ?? "",
		/goes through the game's data library \(ProfileStore\), not DataStoreService/,
	);
});

test("a package whose state the game shares, in two versions, is an error; another isn't", () => {
	const lock = [
		'[[package]]\nname = "littensy/charm"\nversion = "0.10.0"',
		'[[package]]\nname = "littensy/charm"\nversion = "0.11.1"',
		'[[package]]\nname = "jsdotlua/react-is"\nversion = "17.2.1"',
		'[[package]]\nname = "jsdotlua/react-is"\nversion = "17.1.0"',
	].join("\n\n");
	assert.deepEqual(
		duplicateErrors(lock).map((error) => error.split(" is installed")[0]),
		["wally.lock: littensy/charm"],
	);
});

test("creating a class Roblox has deprecated names what to use, unless the line above says why", () => {
	const source = [
		'local mover = Instance.new("BodyVelocity")',
		'-- Instance.new("BodyVelocity")',
		"-- deprecated: the old boats are tuned to it",
		'local old = Instance.new("BodyVelocity")',
		'local part = Instance.new("Part")',
	].join("\n");
	const errors = deprecatedErrors("A.luau", source);
	assert.equal(errors.length, 1);
	assert.match(errors[0] ?? "", /^A\.luau:1: .*BodyVelocity: use LinearVelocity\./);
});

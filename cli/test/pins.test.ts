import assert from "node:assert/strict";
import { test } from "node:test";
import { movePins, readPins } from "../src/domain/kit/pins.ts";

const mise = (rojo: string, wally = "0.3.2") =>
	`[tools]\nnode = "24.22.1"\n"github:rojo-rbx/rojo" = "${rojo}"\n"github:UpliftGames/wally" = "${wally}"\n`;

test("moves a tool the game left at the version Baseplate wrote", () => {
	const base = readPins({ "mise.toml": mise("7.7.1") });
	const result = movePins(base, { "mise.toml": mise("7.7.1") }, readPins({ "mise.toml": mise("7.8.0") }));
	assert.deepEqual(result.files, { "mise.toml": mise("7.8.0") });
	assert.deepEqual(result.moved, ["mise.toml: github:rojo-rbx/rojo 7.7.1 → 7.8.0"]);
	assert.deepEqual(result.kept, []);
});

test("keeps a tool the game moved itself, and keeps it at the next release too", () => {
	const base = readPins({ "mise.toml": mise("7.7.1") });
	const first = movePins(base, { "mise.toml": mise("7.9.0") }, readPins({ "mise.toml": mise("7.8.0") }));
	assert.deepEqual(first.files, {});
	assert.deepEqual(first.kept, ["mise.toml: github:rojo-rbx/rojo stays at your 7.9.0 (this release has 7.8.0)"]);
	const next = movePins(first.pins, { "mise.toml": mise("7.9.0") }, readPins({ "mise.toml": mise("7.10.0") }));
	assert.deepEqual(next.files, {});
	assert.equal(next.moved.length, 0);
});

test("leaves alone a tool the game added and one it took out", () => {
	const base = readPins({ "mise.toml": mise("7.7.1") });
	const ours = `[tools]\nnode = "24.22.1"\n"github:rojo-rbx/rojo" = "7.7.1"\nlune = "0.10.0"\n`;
	const theirs = readPins({ "mise.toml": `${mise("7.7.1", "0.4.0")}lune = "0.11.0"\n` });
	const result = movePins(base, { "mise.toml": ours }, theirs);
	assert.deepEqual(result.files, {});
	assert.deepEqual(result.moved, []);
	assert.ok(
		!("github:UpliftGames/wally" in (result.pins["mise.toml"] ?? {})),
		"taken out, so the game's to bring back",
	);
});

const wally = (charm: string, extra = "") =>
	`[package]\nname = "local/game"\nversion = "0.1.0"\n\n[dependencies]\nCharm = "littensy/charm@=${charm}"\nVide = "centau/vide@=0.4.1"\n${extra}\n[server-dependencies]\nProfileStore = "lm-loleris/profilestore@=1.0.3"\n`;

test("moves a Wally package by section, and keeps the game's own packages", () => {
	const base = readPins({ "wally.toml": wally("0.11.1") });
	const ours = wally("0.11.1", 'Mine = "me/mine@=1.0.0"\n');
	const result = movePins(base, { "wally.toml": ours }, readPins({ "wally.toml": wally("0.12.0") }));
	assert.deepEqual(result.files, { "wally.toml": wally("0.12.0", 'Mine = "me/mine@=1.0.0"\n') });
	assert.deepEqual(result.moved, ["wally.toml: dependencies.Charm littensy/charm@=0.11.1 → littensy/charm@=0.12.0"]);
});

const pkg = (react: string, typescript = "5.9.3") =>
	`{\n\t"name": "game",\n\t"dependencies": {\n\t\t"@rbxts/react": "${react}"\n\t},\n\t"devDependencies": {\n\t\t"typescript": "${typescript}"\n\t}\n}\n`;

test("moves an npm package by section, keeping the file's layout", () => {
	const base = readPins({ "package.json": pkg("17.3.7") });
	const result = movePins(
		base,
		{ "package.json": pkg("17.3.7", "6.0.0") },
		readPins({ "package.json": pkg("17.4.0", "5.9.4") }),
	);
	assert.deepEqual(result.files, { "package.json": pkg("17.4.0", "6.0.0") });
	assert.deepEqual(result.moved, ["package.json: dependencies.@rbxts/react 17.3.7 → 17.4.0"]);
	assert.deepEqual(result.kept, [
		"package.json: devDependencies.typescript stays at your 6.0.0 (this release has 5.9.4)",
	]);
});

test("moves the pnpm that package.json's packageManager names", () => {
	const manifest = (pnpm: string) => `{\n\t"name": "game",\n\t"packageManager": "pnpm@${pnpm}"\n}\n`;
	const result = movePins(
		readPins({ "package.json": manifest("10.1.0") }),
		{ "package.json": manifest("10.1.0") },
		readPins({ "package.json": manifest("10.2.0") }),
	);
	assert.deepEqual(result.files, { "package.json": manifest("10.2.0") });
	assert.deepEqual(result.moved, ["package.json: packageManager pnpm@10.1.0 → pnpm@10.2.0"]);
});

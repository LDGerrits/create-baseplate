import assert from "node:assert/strict";
import { test } from "node:test";
import {
	addTools,
	lockedNames,
	onlyTools,
	pathEntries,
	readTools,
	removeTool,
	setToolVersion,
	splitLock,
	withLockBlocks,
	withoutPathEntries,
	withPathEntries,
} from "../src/domain/kit/mise-file.ts";
import { miseVersions } from "../template/shared/.baseplate/tooling/lib/tool-pins.ts";

const MISE = `[tools]
node = "24.0.0"
# Formats.
"aqua:biomejs/biome" = "2.0.0"
"github:rojo-rbx/rojo" = { version = "7.7.1", exe = "rojo" }

[env]
_.path = [
	"{{config_root}}/a",
]
`;

test("reads the tools table by name, as written, with the value", () => {
	const tools = readTools(MISE);
	assert.deepEqual(
		tools.map((tool) => [tool.name, tool.key, tool.version]),
		[
			["node", "node", "24.0.0"],
			["aqua:biomejs/biome", '"aqua:biomejs/biome"', "2.0.0"],
			["github:rojo-rbx/rojo", '"github:rojo-rbx/rojo"', "7.7.1"],
		],
	);
	assert.equal(readTools("[env]\nnode = 1\n").length, 0, "only [tools]");
});

test("sets a tool's version in a plain pin and in a table, touching nothing else", () => {
	const moved = setToolVersion(setToolVersion(MISE, "node", "25.0.0"), "github:rojo-rbx/rojo", "7.8.0");
	assert.equal(moved, MISE.replace("24.0.0", "25.0.0").replace("7.7.1", "7.8.0"));
	assert.equal(setToolVersion(MISE, "missing", "1"), MISE);
});

test("adds tools at the end of the table, before the next one, and at the end of a file", () => {
	assert.equal(addTools(MISE, 'bun = "1.0.0"\n'), MISE.replace('exe = "rojo" }\n', 'exe = "rojo" }\nbun = "1.0.0"\n'));
	assert.equal(addTools('[tools]\nnode = "1"\n', 'bun = "2"\n'), '[tools]\nnode = "1"\nbun = "2"\n');
});

test("removes a tool with the comment lines above it", () => {
	assert.doesNotMatch(removeTool(MISE, "aqua:biomejs/biome"), /biome|Formats/);
	assert.match(removeTool(MISE, "aqua:biomejs/biome"), /node = "24\.0\.0"\n"github/);
});

test("keeps only the tools wanted, and the other tables as they were", () => {
	assert.equal(
		onlyTools(MISE, new Set(["node"])),
		'[tools]\nnode = "24.0.0"\n\n[env]\n_.path = [\n\t"{{config_root}}/a",\n]\n',
	);
});

test("adds entries to _.path, and leaves a list with comments to a person", () => {
	assert.deepEqual(pathEntries(MISE), ["{{config_root}}/a"]);
	assert.equal(withPathEntries(MISE, ["{{config_root}}/a"]), undefined, "already there");
	assert.match(
		withPathEntries(MISE, ["{{config_root}}/b"]) ?? "",
		/\t"\{\{config_root\}\}\/a",\n\t"\{\{config_root\}\}\/b",\n\]/,
	);
	assert.equal(withPathEntries('_.path = [\n\t"a", # why\n]\n', ["b"]), undefined);
});

const LOCK = `# header

[[tools.alpha]]
version = "1"

[[tools."github:b/b"]]
version = "2"

[[tools.zeta]]
version = "3"
`;

test("splits a lock into its head and one block per tool, by name", () => {
	const { head, blocks } = splitLock(LOCK);
	assert.equal(head, "# header\n");
	assert.deepEqual(
		blocks.map((block) => block.name),
		["alpha", "github:b/b", "zeta"],
	);
	assert.deepEqual([...lockedNames(LOCK)], ["alpha", "github:b/b", "zeta"]);
});

test("puts a tool's block in the lock in name order, or in place of the one it replaces", () => {
	const inserted = withLockBlocks(LOCK, [{ name: "github:c/c", text: '[[tools."github:c/c"]]\nversion = "9"\n' }]);
	assert.deepEqual([...lockedNames(inserted)], ["alpha", "github:b/b", "github:c/c", "zeta"]);
	const replaced = withLockBlocks(LOCK, [{ name: "alpha", text: '[[tools.alpha]]\nversion = "8"\n' }]);
	assert.equal(replaced, LOCK.replace('version = "1"', 'version = "8"'));
	assert.equal(withLockBlocks(LOCK, []), LOCK);
});

test("a tool's trailing comment is neither its version nor lost when the version moves", () => {
	const mise =
		'[tools]\n"github:rojo-rbx/rojo" = "7.4.4" # pinned for the plugin\nnode = { version = "24.0.0" } # lts\n';
	assert.deepEqual(
		readTools(mise).map((tool) => [tool.name, tool.version]),
		[
			["github:rojo-rbx/rojo", "7.4.4"],
			["node", "24.0.0"],
		],
	);
	assert.equal(
		setToolVersion(mise, "github:rojo-rbx/rojo", "7.7.1"),
		mise.replace('"7.4.4"', '"7.7.1"'),
		"the comment stays",
	);
	assert.deepEqual(
		[...miseVersions(mise)],
		[
			["github:rojo-rbx/rojo", "7.4.4"],
			["node", "24.0.0"],
		],
	);
});

test("_.path reads single-quoted entries, and is left as it is when it has every entry", () => {
	const mise = "[env]\n_.path = ['{{config_root}}/a', \"{{config_root}}/b\"]\n";
	assert.deepEqual(pathEntries(mise), ["{{config_root}}/a", "{{config_root}}/b"]);
	assert.equal(withPathEntries(mise, ["{{config_root}}/a"]), undefined);
	assert.equal(
		withoutPathEntries(mise, () => false),
		mise,
		"nothing to drop, so not rewritten",
	);
	assert.equal(
		withoutPathEntries(mise, (entry) => entry.endsWith("/b")),
		"[env]\n_.path = [\n\t'{{config_root}}/a',\n]\n",
		"each entry keeps its quotes",
	);
});

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
	describe,
	isOpen,
	mergeJson,
	mergeWorlds,
	type Outcome,
	type Run,
	realRun,
	restoreWorld,
	snapshotWorld,
	syncStale,
} from "./world-merge.ts";

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), "world-merge-test-"));

function put(root: string, files: Record<string, string | null>) {
	for (const [name, content] of Object.entries(files)) {
		const file = path.join(root, ...name.split("/"));
		if (content === null) {
			fs.rmSync(file, { force: true });
		} else {
			fs.mkdirSync(path.dirname(file), { recursive: true });
			fs.writeFileSync(file, content);
		}
	}
}

function read(root: string, name: string): string | undefined {
	const file = path.join(root, ...name.split("/"));
	return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;
}

function repository(files: Record<string, string>, place = "") {
	const top = folder();
	const world = path.join(top, place, "world");
	const run = (...args: string[]) => {
		const result = realRun("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: top });
		assert.equal(result.status, 0, result.stderr);
	};
	run("init", "-q");
	put(world, files);
	fs.writeFileSync(path.join(top, ".gitignore"), "ignored.txt\n");
	run("add", "-A");
	run("commit", "-qm", "base");
	return { top, world, run };
}

const fakeRbxMerge: Run = (command, args, options) => {
	if (command !== "rbx-merge") return realRun(command, args, options);
	const value = (flag: string) => args[args.indexOf(flag) + 1] as string;
	if (args[0] === "textconv") return { status: 0, stdout: fs.readFileSync(args[1] as string, "utf8"), stderr: "" };
	const [ours, theirs] = [value("--ours"), value("--theirs")].map((file) => fs.readFileSync(file, "utf8"));
	if (ours?.includes("CONFLICT") || theirs?.includes("CONFLICT")) {
		fs.mkdirSync(value("--stash-dir"), { recursive: true });
		fs.writeFileSync(path.join(value("--stash-dir"), "conflicts.txt"), "resolution = unresolved\n");
		return { status: 1, stdout: "", stderr: "" };
	}
	fs.writeFileSync(value("--out"), `${ours}+${theirs}`);
	return { status: 0, stdout: "", stderr: "" };
};

function mergeFrom(
	files: {
		base: Record<string, string>;
		studio: Record<string, string | null>;
		current: Record<string, string | null>;
	},
	settled?: string,
) {
	const baseCopy = folder();
	for (const [name, content] of Object.entries(files.base)) put(baseCopy, { [name]: content });
	const { top, world } = repository(files.base);
	const studio = folder();
	const current = folder();
	for (const root of [studio, current, world]) fs.cpSync(baseCopy, root, { recursive: true });
	put(studio, files.studio);
	put(current, files.current);
	put(world, files.current);
	const outcome = mergeWorlds({
		base: baseCopy,
		studio,
		current,
		world,
		rel: "world",
		top,
		settled,
		run: fakeRbxMerge,
	});
	return { outcome, world };
}

test("a file only Studio changed is taken, added or deleted", () => {
	const { outcome, world } = mergeFrom({
		base: { "a.txt": "one\n", "gone.txt": "x\n" },
		studio: { "a.txt": "two\n", "gone.txt": null, "new/b.txt": "b\n" },
		current: {},
	});
	assert.equal(read(world, "a.txt"), "two\n");
	assert.equal(read(world, "gone.txt"), undefined);
	assert.equal(read(world, "new/b.txt"), "b\n");
	assert.deepEqual(outcome.taken, ["a.txt", "new/b.txt"]);
	assert.deepEqual(outcome.removed, ["gone.txt"]);
	assert.deepEqual(outcome.conflicts, []);
});

test("a file only the pull changed stays, and so does one both made the same", () => {
	const { outcome, world } = mergeFrom({
		base: { "a.txt": "one\n", "same.txt": "x\n" },
		studio: { "same.txt": "y\n" },
		current: { "a.txt": "pulled\n", "same.txt": "y\n", "pulled.txt": "new\n" },
	});
	assert.equal(read(world, "a.txt"), "pulled\n");
	assert.equal(read(world, "pulled.txt"), "new\n");
	assert.equal(describe(outcome), "  Studio's place held no changes that world/ lacked.");
});

test("a file Studio deleted and the pull changed stays; one the pull deleted and Studio changed is a conflict that keeps Studio's version", () => {
	const { outcome, world } = mergeFrom({
		base: { "a.txt": "one\n", "b.txt": "one\n" },
		studio: { "a.txt": null, "b.txt": "studio\n" },
		current: { "a.txt": "pulled\n", "b.txt": null },
	});
	assert.equal(read(world, "a.txt"), "pulled\n");
	assert.equal(read(world, "b.txt"), undefined);
	assert.equal(outcome.kept.length, 1);
	assert.match(outcome.kept[0] ?? "", /a\.txt: Studio deleted it, but the pull changed it/);
	const [conflict] = outcome.conflicts;
	assert.equal(conflict?.file, "b.txt");
	assert.match(conflict?.steps ?? "", /the pull deleted it and Studio changed it/);
	assert.equal(fs.readFileSync(path.join(conflict?.stash ?? "", "theirs"), "utf8"), "studio\n");
});

test("a file the pull and Studio both added differently is a conflict that keeps the pull's", () => {
	const { outcome, world } = mergeFrom({
		base: {},
		studio: { "Tower.rbxm": "studio\n", "a.txt": "studio\n" },
		current: { "Tower.rbxm": "pulled\n", "a.txt": "pulled\n" },
	});
	assert.equal(read(world, "Tower.rbxm"), "pulled\n");
	assert.equal(read(world, "a.txt"), "pulled\n");
	assert.deepEqual(
		outcome.conflicts.map((conflict) => conflict.file),
		["Tower.rbxm", "a.txt"],
	);
	for (const conflict of outcome.conflicts) {
		assert.match(conflict.steps, /the pull and Studio both added it/);
		assert.equal(fs.readFileSync(path.join(conflict.stash, "theirs"), "utf8"), "studio\n");
	}
});

test("text both changed merges apart edits and conflicts on the same line, leaving the file as the pull had it", () => {
	const base = "1\n2\n3\n4\n5\n6\n7\n8\n9\n";
	const clean = mergeFrom({
		base: { "a.luau": base },
		studio: { "a.luau": base.replace("2", "studio") },
		current: { "a.luau": base.replace("8", "pull") },
	});
	assert.equal(read(clean.world, "a.luau"), base.replace("2", "studio").replace("8", "pull"));
	assert.deepEqual(clean.outcome.merged, ["a.luau"]);

	const clash = mergeFrom({
		base: { "a.luau": base },
		studio: { "a.luau": base.replace("2", "studio") },
		current: { "a.luau": base.replace("2", "pull") },
	});
	assert.equal(read(clash.world, "a.luau"), base.replace("2", "pull"));
	assert.equal(clash.outcome.conflicts.length, 1);
	const [conflict] = clash.outcome.conflicts;
	assert.equal(fs.readFileSync(path.join(conflict?.stash ?? "", "theirs"), "utf8"), base.replace("2", "studio"));
	assert.match(fs.readFileSync(path.join(conflict?.stash ?? "", "merged.txt"), "utf8"), /<<<<<<</);
	assert.ok(isOpen(conflict as NonNullable<typeof conflict>));
});

test("project files merge key by key, whatever their layout, and conflict on a key both changed", () => {
	const project = (properties: Record<string, unknown>) =>
		`${JSON.stringify({ tree: { $properties: properties } }, null, "\t")}\n`;
	const base = project({ Brightness: 1, ClockTime: 14, Technology: "Future" });
	const clean = mergeFrom({
		base: { "lighting.project.json": base },
		studio: {
			"lighting.project.json": JSON.stringify({
				tree: { $properties: { Technology: "Future", ClockTime: 14, Brightness: 3 } },
			}),
		},
		current: { "lighting.project.json": project({ Brightness: 1, ClockTime: 9, Technology: "Future" }) },
	});
	assert.deepEqual(JSON.parse(read(clean.world, "lighting.project.json") ?? ""), {
		tree: { $properties: { Brightness: 3, ClockTime: 9, Technology: "Future" } },
	});
	assert.deepEqual(clean.outcome.merged, ["lighting.project.json"]);

	const clash = mergeFrom({
		base: { "lighting.project.json": base },
		studio: { "lighting.project.json": project({ Brightness: 3, ClockTime: 14, Technology: "Future" }) },
		current: { "lighting.project.json": project({ Brightness: 2, ClockTime: 14, Technology: "Future" }) },
	});
	assert.equal(
		read(clash.world, "lighting.project.json"),
		project({ Brightness: 2, ClockTime: 14, Technology: "Future" }),
	);
	assert.match(clash.outcome.conflicts[0]?.steps ?? "", /both changed tree\.\$properties\.Brightness/);
});

test("a layout-only difference in a project file is no change", () => {
	const { outcome } = mergeFrom({
		base: { "a.project.json": '{\n\t"a": { "Enum": 0 }\n}\n' },
		studio: { "a.project.json": '{"a":{"Enum":0}}' },
		current: {},
	});
	assert.equal(outcome.taken.length + outcome.merged.length, 0);
});

test("mergeJson merges nested keys and reports the path of a clash", () => {
	const clashes: string[] = [];
	assert.deepEqual(mergeJson({ a: { b: 1, c: 1 } }, { a: { b: 2, c: 1 } }, { a: { b: 1, c: 3 }, d: 4 }, [], clashes), {
		a: { b: 2, c: 3 },
		d: 4,
	});
	assert.deepEqual(clashes, []);
	mergeJson({ a: { b: 1 } }, { a: { b: 2 } }, { a: { b: 3 } }, [], clashes);
	mergeJson({ k: 1 }, {}, { k: 2 }, [], clashes);
	assert.deepEqual(clashes, ["a.b", "k"]);
});

test("Roblox files go through rbx-merge: a clean merge is written, a conflict stashes and keeps the pull's", () => {
	const clean = mergeFrom({
		base: { "Fort.rbxm": "base" },
		studio: { "Fort.rbxm": "studio" },
		current: { "Fort.rbxm": "pulled" },
	});
	assert.equal(read(clean.world, "Fort.rbxm"), "pulled+studio");
	assert.deepEqual(clean.outcome.merged, ["Fort.rbxm"]);

	const clash = mergeFrom({
		base: { "Fort.rbxm": "base" },
		studio: { "Fort.rbxm": "CONFLICT" },
		current: { "Fort.rbxm": "pulled" },
	});
	assert.equal(read(clash.world, "Fort.rbxm"), "pulled");
	const [conflict] = clash.outcome.conflicts;
	assert.match(
		conflict?.steps ?? "",
		/rbx-merge resolve --stash-dir \.rbxmerge\/world\/Fort\.rbxm --out world\/Fort\.rbxm/,
	);
	assert.ok(isOpen(conflict as NonNullable<typeof conflict>));
	fs.writeFileSync(path.join(conflict?.stash ?? "", "conflicts.txt"), "resolution = theirs\n");
	assert.ok(!isOpen(conflict as NonNullable<typeof conflict>), "once the report is filled in, it is no longer open");
});

test("a conflict keeps Studio's side; once resolved, the file is left alone until Studio changes it again, and then only that change merges", () => {
	const sides = folder();
	const clash = mergeFrom(
		{ base: { "Fort.rbxm": "base" }, studio: { "Fort.rbxm": "CONFLICT" }, current: { "Fort.rbxm": "pulled" } },
		sides,
	);
	assert.equal(clash.outcome.conflicts.length, 1);
	assert.equal(read(sides, "Fort.rbxm"), "CONFLICT");

	const settled = mergeFrom(
		{ base: { "Fort.rbxm": "base" }, studio: { "Fort.rbxm": "CONFLICT" }, current: { "Fort.rbxm": "resolved" } },
		sides,
	);
	assert.equal(read(settled.world, "Fort.rbxm"), "resolved");
	assert.deepEqual(settled.outcome, { taken: [], merged: [], removed: [], kept: [], conflicts: [] } satisfies Outcome);

	const later = mergeFrom(
		{ base: { "Fort.rbxm": "base" }, studio: { "Fort.rbxm": "studio again" }, current: { "Fort.rbxm": "resolved" } },
		sides,
	);
	assert.equal(
		read(later.world, "Fort.rbxm"),
		"resolved+studio again",
		"merged from Studio's side at the conflict, not the build's base",
	);
	assert.deepEqual(later.outcome.merged, ["Fort.rbxm"]);
});

test("a folder that Studio's save made one file replaces its files, unless the pull changed them", () => {
	const base = { "Trees/Oak.rbxm": "oak", "Trees/Elm.rbxm": "elm" };
	const studio = { "Trees/Oak.rbxm": null, "Trees/Elm.rbxm": null, "Trees.rbxm": "both" };
	const untouched = mergeFrom({ base, studio, current: {} });
	assert.equal(read(untouched.world, "Trees.rbxm"), "both");
	assert.equal(fs.existsSync(path.join(untouched.world, "Trees")), false);

	const sides = folder();
	const files = { base, studio, current: { "Trees/Ash.rbxm": "ash" } };
	const both = mergeFrom(files, sides);
	assert.equal(read(both.world, "Trees.rbxm"), undefined, "a map with both would hold the trees twice");
	assert.equal(read(both.world, "Trees/Oak.rbxm"), "oak");
	const [conflict] = both.outcome.conflicts;
	assert.match(conflict?.steps ?? "", /keep world\/Trees\/ of the pull, or .* world\/Trees\.rbxm of Studio/);
	assert.equal(read(conflict?.stash ?? "", "theirs/Trees.rbxm"), "both");
	assert.deepEqual(mergeFrom(files, sides).outcome.conflicts, [], "resolved, it stays so");

	const pulled = { "Trees/Oak.rbxm": null, "Trees/Elm.rbxm": null, "Trees.rbxm": "both" };
	assert.deepEqual(mergeFrom({ base, studio: {}, current: pulled }).outcome.conflicts, []);
	const reverse = mergeFrom({ base, studio: { "Trees/Ash.rbxm": "ash" }, current: pulled });
	assert.equal(read(reverse.world, "Trees/Ash.rbxm"), undefined);
	assert.equal(read(reverse.outcome.conflicts[0]?.stash ?? "", "theirs/Trees/Ash.rbxm"), "ash");
});

test("a snapshot restores every file, untracked ones too, and leaves the repository's own index alone", () => {
	const { top, world, run } = repository({ "a.txt": "one\n", "dir/b.txt": "two\n" }, "projects/lobby");
	put(world, { "dir/untracked.txt": "new\n", "a.txt": "changed\n" });
	fs.writeFileSync(path.join(top, "ignored.txt"), "no");
	const before = realRun("git", ["status", "--porcelain"], { cwd: top }).stdout;
	const tree = snapshotWorld(world);
	assert.match(tree ?? "", /^[0-9a-f]{40}$/);
	assert.equal(realRun("git", ["status", "--porcelain"], { cwd: top }).stdout, before);

	put(world, { "a.txt": "later\n", "dir/untracked.txt": null });
	run("add", "-A");
	const into = folder();
	const restored = restoreWorld(tree as string, world, into);
	assert.equal(read(restored, "a.txt"), "changed\n");
	assert.equal(read(restored, "dir/b.txt"), "two\n");
	assert.equal(read(restored, "dir/untracked.txt"), "new\n");
	assert.equal(path.relative(into, restored).replaceAll("\\", "/"), "projects/lobby/world");
});

test("there is no snapshot outside a repository", () => {
	const dir = folder();
	put(dir, { "a.txt": "x" });
	assert.equal(
		snapshotWorld(dir, (command, args, options) =>
			command === "git" ? { status: 128, stdout: "", stderr: "" } : realRun(command, args, options),
		),
		undefined,
	);
});

test("syncStale takes Studio's edits against the build's base and puts them on the pulled world", () => {
	const { top, world, run } = repository(
		{
			"a.txt": "1\n2\n3\n4\n5\n6\n7\n8\n9\n",
			"b.txt": "b\n",
			"Workspace/Old.rbxm": "old",
			"default.project.json": "{}",
		},
		"projects/lobby",
	);
	const base = snapshotWorld(world) as string;
	put(world, { "a.txt": "1\n2\n3\n4\n5\n6\n7\npull\n9\n", "b.txt": "pulled\n", "Workspace/Crate.rbxm": "crate" });
	run("add", "-A");
	const place = path.join(top, "place.rbxl");
	fs.writeFileSync(place, "place");
	const calls: string[][] = [];
	const run2: Run = (command, args, options) => {
		if (command !== "fake-rojo") return fakeRbxMerge(command, args, options);
		calls.push(args);
		const studio = path.dirname(args[1] as string);
		assert.ok(fs.existsSync(path.join(studio, "a.txt")), "syncback runs in a copy of the base world");
		put(studio, {
			"a.txt": "1\nstudio\n3\n4\n5\n6\n7\n8\n9\n",
			"Workspace/Old.rbxm": null,
			"Workspace/Fresh.rbxm": "fresh",
		});
		return { status: 0, stdout: "", stderr: "" };
	};
	const outcome = syncStale({
		worlds: [world],
		base,
		project: "default.project.json",
		place,
		rojo: "fake-rojo",
		run: run2,
	});
	assert.equal(calls.length, 1);
	assert.deepEqual(calls[0]?.slice(2), ["--input", place, "--non-interactive"]);
	assert.equal(read(world, "a.txt"), "1\nstudio\n3\n4\n5\n6\n7\npull\n9\n");
	assert.equal(read(world, "b.txt"), "pulled\n");
	assert.equal(read(world, "Workspace/Crate.rbxm"), "crate");
	assert.equal(read(world, "Workspace/Fresh.rbxm"), "fresh");
	assert.equal(read(world, "Workspace/Old.rbxm"), undefined);
	assert.deepEqual(outcome.merged, ["a.txt"]);
	assert.deepEqual(outcome.taken, ["Workspace/Fresh.rbxm"]);
	assert.deepEqual(outcome.removed, ["Workspace/Old.rbxm"]);
	assert.match(describe(outcome), /Merged Studio's changes into: a\.txt/);
});

test("syncStale fails visibly when Rojo does, and writes nothing", () => {
	const { world } = repository({ "a.txt": "1\n", "default.project.json": "{}" });
	const base = snapshotWorld(world) as string;
	put(world, { "a.txt": "2\n" });
	const failing: Run = (command, args, options) =>
		command === "fake-rojo" ? { status: 1, stdout: "", stderr: "boom" } : realRun(command, args, options);
	assert.throws(
		() =>
			syncStale({
				worlds: [world],
				base,
				project: "default.project.json",
				place: "p.rbxl",
				rojo: "fake-rojo",
				run: failing,
			}),
		/Rojo couldn't sync p\.rbxl against the base world: boom/,
	);
	assert.equal(read(world, "a.txt"), "2\n");
});

test("syncStale merges Studio's edits into a place's world and the shared world alongside it", () => {
	const { top, world, run } = repository(
		{ "a.txt": "1\n2\n3\n4\n5\n6\n7\n8\n9\n", "default.project.json": "{}" },
		"projects/lobby",
	);
	const shared = path.join(top, "projects", "common", "world");
	put(shared, { "s.txt": "1\n2\n3\n4\n5\n6\n7\n8\n9\n", "Rock.rbxm": "rock", "default.project.json": "{}" });
	run("add", "-A");
	const lobby = path.join(top, "projects", "lobby");
	const worlds = [world, shared];
	const base = snapshotWorld(worlds) as string;
	assert.notEqual(base, snapshotWorld(world), "the tree holds the shared world too");

	put(shared, { "s.txt": "1\n2\n3\n4\n5\n6\n7\npull\n9\n", "New.rbxm": "new" });
	put(lobby, { "world.project.json": "{}" });
	const place = path.join(top, "place.rbxl");
	fs.writeFileSync(place, "place");
	const seen: string[] = [];
	const run2: Run = (command, args, options) => {
		if (command !== "fake-rojo") return fakeRbxMerge(command, args, options);
		const project = args[1] as string;
		seen.push(project);
		const studioLobby = path.dirname(project);
		const studioShared = path.join(studioLobby, "..", "common", "world");
		assert.ok(
			fs.existsSync(path.join(studioShared, "s.txt")),
			"the shared world is where the project's paths reach it",
		);
		put(path.join(studioLobby, "world"), { "a.txt": "1\n2\n3\n4\n5\n6\n7\nstudio\n9\n", "Lobby.rbxm": "lobby" });
		put(studioShared, { "s.txt": "1\nstudio\n3\n4\n5\n6\n7\n8\n9\n", "Rock.rbxm": null });
		return { status: 0, stdout: "", stderr: "" };
	};
	const outcome = syncStale({
		worlds,
		from: lobby,
		base,
		project: "world.project.json",
		place,
		rojo: "fake-rojo",
		run: run2,
	});
	assert.equal(seen.length, 1);
	assert.equal(path.basename(seen[0] as string), "world.project.json");
	assert.equal(read(world, "a.txt"), "1\n2\n3\n4\n5\n6\n7\nstudio\n9\n");
	assert.equal(read(world, "Lobby.rbxm"), "lobby");
	assert.equal(read(shared, "s.txt"), "1\nstudio\n3\n4\n5\n6\n7\npull\n9\n");
	assert.equal(read(shared, "New.rbxm"), "new");
	assert.equal(read(shared, "Rock.rbxm"), undefined);
	assert.equal(read(world, "New.rbxm"), undefined);
	assert.deepEqual(outcome.merged, ["../common/world/s.txt"]);
	assert.deepEqual(outcome.taken, ["Lobby.rbxm", "a.txt"]);
	assert.deepEqual(outcome.removed, ["../common/world/Rock.rbxm"]);
});

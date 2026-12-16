import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { gitEdits, share, sourceOf, staleCopies } from "../../scripts/share.ts";
import { recordFile } from "../template/shared/.baseplate/tooling/lib/fingerprint.ts";
import "./helpers.ts";

const template = (files: Record<string, string>) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "share-"));
	for (const [file, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
		fs.writeFileSync(path.join(dir, file), text);
	}
	return dir;
};

test("a base copy that is missing or differs from shared/ is stale", (t) => {
	const dir = template({
		"shared/.baseplate/tooling/scripts/a.ts": "a\n",
		"shared/.baseplate/tooling/scripts/b.ts": "b\n",
		"luau/base/.baseplate/tooling/scripts/a.ts": "a\n",
		"luau/base/.baseplate/tooling/scripts/b.ts": "old\n",
		"typescript/base/.baseplate/tooling/scripts/a.ts": "a\n",
	});
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	assert.deepEqual(staleCopies(dir), [
		"luau/base/.baseplate/tooling/scripts/b.ts",
		"typescript/base/.baseplate/tooling/scripts/b.ts",
	]);
});

test("sharing writes each stale copy, executable bit included, and leaves nothing stale", (t) => {
	const dir = template({
		"shared/.agents/hooks/run": "#!/bin/sh\n",
		"luau/base/AGENTS.md": "",
		"typescript/base/AGENTS.md": "",
	});
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	fs.chmodSync(path.join(dir, "shared/.agents/hooks/run"), 0o755);
	assert.deepEqual(share(dir, { edited: () => false }), {
		written: ["luau/base/.agents/hooks/run", "typescript/base/.agents/hooks/run"],
		kept: [],
		removed: [],
	});
	assert.equal(fs.readFileSync(path.join(dir, "luau/base/.agents/hooks/run"), "utf8"), "#!/bin/sh\n");
	if (process.platform !== "win32") {
		assert.equal(fs.statSync(path.join(dir, "typescript/base/.agents/hooks/run")).mode & 0o111, 0o111);
	}
	assert.deepEqual(staleCopies(dir), []);
});

test("a line marked for one language reaches only that language's base, without its mark", (t) => {
	const dir = template({
		"shared/.agents/skills/a/SKILL.md":
			"Both.\nIn Luau. <!-- when: language=luau -->\nIn TypeScript. <!-- when: language=typescript -->\n",
		"shared/.baseplate/tooling/tasks.toml": 'run = "a"\ndepends = ["generate"] # when: language=luau\n',
		"luau/base/AGENTS.md": "",
		"typescript/base/AGENTS.md": "",
	});
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	share(dir, { edited: () => false });
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
	assert.equal(read("luau/base/.agents/skills/a/SKILL.md"), "Both.\nIn Luau.\n");
	assert.equal(read("typescript/base/.agents/skills/a/SKILL.md"), "Both.\nIn TypeScript.\n");
	assert.equal(read("luau/base/.baseplate/tooling/tasks.toml"), 'run = "a"\ndepends = ["generate"]\n');
	assert.equal(read("typescript/base/.baseplate/tooling/tasks.toml"), 'run = "a"\n');
	assert.deepEqual(staleCopies(dir), []);
	assert.equal(sourceOf(dir, "luau/base/.agents/skills/a/SKILL.md"), "shared/.agents/skills/a/SKILL.md");
});

test("a mark for a language no base has is refused", (t) => {
	const dir = template({
		"shared/a.md": "Oops. <!-- when: language=lua -->\n",
		"luau/base/AGENTS.md": "",
	});
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	assert.throws(() => share(dir, { edited: () => false }), /shared\/a\.md:1 .*lua/);
});

test("in a repo, a marked copy as committed in shared/ is the script's to update", (t) => {
	const dir = template({
		"shared/a.md": "Both.\nIn Luau. <!-- when: language=luau -->\n",
		"luau/base/AGENTS.md": "",
		"typescript/base/AGENTS.md": "",
	});
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	const git = (...args: string[]) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });
	git("init", "-q");
	git("add", ".");
	git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "base");
	share(dir, gitEdits(dir));
	fs.rmSync(recordFile(dir, "baseplate-shared.json") ?? "", { force: true });
	fs.writeFileSync(path.join(dir, "shared/a.md"), "Both, changed.\nIn Luau. <!-- when: language=luau -->\n");
	assert.deepEqual(share(dir, gitEdits(dir)).kept, []);
	assert.equal(fs.readFileSync(path.join(dir, "luau/base/a.md"), "utf8"), "Both, changed.\nIn Luau.\n");
});

test("sharing keeps a copy edited in its base, and names it instead of writing it", (t) => {
	const dir = template({
		"shared/.baseplate/tooling/scripts/a.ts": "a\n",
		"luau/base/.baseplate/tooling/scripts/a.ts": "edited in the base\n",
		"typescript/base/.baseplate/tooling/scripts/a.ts": "old\n",
	});
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	const edited = (copy: string) => copy.startsWith("luau/");
	assert.deepEqual(share(dir, { edited }), {
		written: ["typescript/base/.baseplate/tooling/scripts/a.ts"],
		kept: ["luau/base/.baseplate/tooling/scripts/a.ts"],
		removed: [],
	});
	assert.equal(
		fs.readFileSync(path.join(dir, "luau/base/.baseplate/tooling/scripts/a.ts"), "utf8"),
		"edited in the base\n",
	);
});

test("sharing refuses to write a copy through a symbolic link in a base", (t) => {
	const dir = template({
		"shared/.claude/skills/a/SKILL.md": "a\n",
		"luau/base/.agents/skills/a/SKILL.md": "the real one\n",
		"typescript/base/AGENTS.md": "",
	});
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	fs.mkdirSync(path.join(dir, "luau/base/.claude"));
	fs.symlinkSync("../.agents/skills", path.join(dir, "luau/base/.claude/skills"));
	assert.throws(() => share(dir, { edited: () => false }), /symbolic link luau\/base\/\.claude\/skills/);
	assert.equal(fs.readFileSync(path.join(dir, "luau/base/.agents/skills/a/SKILL.md"), "utf8"), "the real one\n");
});

test("sharing has git ignore the copies, which it makes, and only them", (t) => {
	const dir = template({
		"shared/.agents/hooks/run": "#!/bin/sh\n",
		"shared/.baseplate/tooling/scripts/a.ts": "a\n",
		"luau/base/AGENTS.md": "",
		"typescript/base/AGENTS.md": "",
	});
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	share(dir, { edited: () => false });
	const ignored = fs
		.readFileSync(path.join(dir, ".gitignore"), "utf8")
		.split("\n")
		.filter((line) => line !== "" && !line.startsWith("#"));
	assert.deepEqual(ignored, ["/*/base/.agents/hooks/run", "/*/base/.baseplate/tooling/scripts/a.ts"]);
});

test("a base's file that is a copy of shared/ names its source there, and only such a file does", (t) => {
	const dir = template({
		"shared/.baseplate/tooling/scripts/a.ts": "a\n",
		"luau/base/.baseplate/tooling/scripts/b.ts": "b\n",
	});
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	assert.equal(sourceOf(dir, "luau/base/.baseplate/tooling/scripts/a.ts"), "shared/.baseplate/tooling/scripts/a.ts");
	assert.equal(
		sourceOf(dir, "typescript/base/.baseplate/tooling/scripts/a.ts"),
		"shared/.baseplate/tooling/scripts/a.ts",
	);
	assert.equal(sourceOf(dir, "luau/base/.baseplate/tooling/scripts/b.ts"), undefined);
	assert.equal(sourceOf(dir, "luau/extras/x/files/.baseplate/tooling/scripts/a.ts"), undefined);
	assert.equal(sourceOf(dir, "shared/.baseplate/tooling/scripts/a.ts"), undefined);
});

test("in a repo, a copy as committed in shared/ is the script's to update, and one changed since is not", (t) => {
	const dir = template({
		"shared/.baseplate/tooling/scripts/a.ts": "a\n",
		"shared/.baseplate/tooling/scripts/b.ts": "b\n",
		"luau/base/.baseplate/tooling/scripts/a.ts": "a\n",
		"luau/base/.baseplate/tooling/scripts/b.ts": "edited in the base\n",
	});
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	const git = (...args: string[]) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });
	git("init", "-q");
	git("add", "shared");
	git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "shared");
	fs.writeFileSync(path.join(dir, "shared/.baseplate/tooling/scripts/a.ts"), "a, changed\n");
	fs.writeFileSync(path.join(dir, "shared/.baseplate/tooling/scripts/b.ts"), "b, changed\n");
	assert.deepEqual(share(dir, gitEdits(dir)), {
		written: ["luau/base/.baseplate/tooling/scripts/a.ts"],
		kept: ["luau/base/.baseplate/tooling/scripts/b.ts"],
		removed: [],
	});
});

test("a file git tracks in a base is the base's own, though another branch recorded a copy there", (t) => {
	const dir = template({
		"shared/.baseplate/tooling/scripts/a.ts": "a\n",
		"luau/base/.baseplate/tooling/scripts/b.ts": "the base's own\n",
	});
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	const git = (...args: string[]) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });
	git("init", "-q");
	git("add", ".");
	git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "base");
	const record = recordFile(dir, "baseplate-shared.json");
	assert.ok(record);
	fs.writeFileSync(record, JSON.stringify({ "luau/base/.baseplate/tooling/scripts/b.ts": "a copy's hash" }));
	assert.deepEqual(gitEdits(dir).previous, []);
	assert.deepEqual(share(dir, gitEdits(dir)).kept, []);
});

test("sharing deletes a base's copy of a file shared/ no longer has, unless it was edited in the base", (t) => {
	const dir = template({
		".gitignore": "# Written by scripts/share.ts: each base's copies of shared/.\n/*/base/hooks/old.ts\n",
		"shared/lib/new.ts": "new\n",
		"luau/base/hooks/old.ts": "old\n",
		"typescript/base/hooks/old.ts": "edited in the base\n",
	});
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	const edited = (copy: string) => copy.startsWith("typescript/");
	assert.deepEqual(share(dir, { edited }), {
		written: ["luau/base/lib/new.ts", "typescript/base/lib/new.ts"],
		kept: ["typescript/base/hooks/old.ts"],
		removed: ["luau/base/hooks/old.ts"],
	});
	assert.ok(!fs.existsSync(path.join(dir, "luau/base/hooks/old.ts")));
	assert.ok(fs.existsSync(path.join(dir, "typescript/base/hooks/old.ts")));
});

test("sharing deletes a copy it wrote of a file that left shared/, when a pull already rewrote .gitignore", (t) => {
	const dir = template({
		".gitignore": "# Written by scripts/share.ts: each base's copies of shared/.\n/*/base/lib/new.ts\n",
		"shared/lib/new.ts": "new\n",
		"luau/base/lib/old.ts": "old\n",
		"typescript/base/lib/old.ts": "old\n",
	});
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	const previous = ["luau/base/lib/old.ts", "typescript/base/lib/old.ts"];
	assert.deepEqual(share(dir, { edited: () => false, previous }), {
		written: ["luau/base/lib/new.ts", "typescript/base/lib/new.ts"],
		kept: [],
		removed: previous,
	});
	assert.ok(!fs.existsSync(path.join(dir, "luau/base/lib/old.ts")));
});

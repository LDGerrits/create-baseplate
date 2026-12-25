import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pushedCommits, whyNot } from "./pre-push.ts";

const NONE = "0".repeat(40);
const [A, B] = ["a".repeat(40), "b".repeat(40)];

test("a push is checked for the commits it brings to a branch, once each", () => {
	const lines = [
		`refs/heads/coins ${A} refs/heads/coins ${NONE}`,
		`HEAD ${A} refs/heads/copy ${B}`,
		`refs/heads/shop ${B} refs/heads/shop ${A}`,
	];
	assert.deepEqual(pushedCommits(`${lines.join("\n")}\n`), [A, B]);
});

test("a push that only deletes a branch or brings a tag has nothing to check", () => {
	assert.deepEqual(pushedCommits(`(delete) ${NONE} refs/heads/coins ${A}\n`), []);
	assert.deepEqual(pushedCommits(`refs/tags/v1 ${A} refs/tags/v1 ${NONE}\n`), []);
	assert.deepEqual(pushedCommits(""), []);
});

test("a check that ran out of time isn't blamed on the code", () => {
	assert.match(whyNot(124), /ran out of time.*push again/);
	assert.match(whyNot(1), /didn't pass.*commit that and push again/);
});

test("the hook gives the check and Git LFS what git says of the push, and a failed check stops it before LFS uploads", {
	skip: process.platform === "win32",
}, () => {
	const home = fs.mkdtempSync(path.join(os.tmpdir(), "push-hook-"));
	const said = path.join(home, "said");
	const script = (name: string, text: string) => {
		fs.writeFileSync(path.join(home, name), `#!/bin/sh\n${text}\n`, { mode: 0o755 });
	};
	script("mise", `[ "$1" = exec ] || exit 0\necho "check $(cat)" >> "${said}"\nexit "$CHECK"`);
	script("git-lfs", "");
	script("git", `echo "$* $(cat)" >> "${said}"`);
	const push = (check: string) => {
		fs.rmSync(said, { force: true });
		const hook = path.join(import.meta.dirname, "../../../.githooks/pre-push");
		const env = { ...process.env, PATH: `${home}:${process.env.PATH}`, CHECK: check };
		const { status } = spawnSync("sh", [hook, "origin", "url"], { input: "ref sha ref sha\n", env });
		return { status, said: fs.readFileSync(said, "utf8").trim().split("\n") };
	};
	try {
		assert.deepEqual(push("0"), {
			status: 0,
			said: ["check ref sha ref sha", "lfs pre-push origin url ref sha ref sha"],
		});
		assert.deepEqual(push("1"), { status: 1, said: ["check ref sha ref sha"] });
	} finally {
		fs.rmSync(home, { recursive: true, force: true });
	}
});

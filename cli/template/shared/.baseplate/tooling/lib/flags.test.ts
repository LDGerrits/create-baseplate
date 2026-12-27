import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { flagsIn, noteOf, savedOnWindows, takeFlag } from "./flags.ts";

test("--flag takes a flag's name, and leaves actions alone", () => {
	assert.deepEqual(takeFlag(["wait 1"]), { asked: false, rest: ["wait 1"] });
	assert.deepEqual(takeFlag(["--flag", "wait 1"]), { asked: true, rest: ["wait 1"] });
	assert.deepEqual(takeFlag(["--flag", "20261211-021744-f58", "shot"]), {
		asked: true,
		name: "20261211-021744-f58",
		rest: ["shot"],
	});
});

test("flags are listed oldest first, with their notes", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flags-"));
	try {
		assert.deepEqual(flagsIn(path.join(dir, "none")), []);
		for (const name of ["20261212-000000-f1", "20261211-000000-f9"]) {
			fs.mkdirSync(path.join(dir, name));
			fs.writeFileSync(path.join(dir, name, "bundle.json"), "{}");
		}
		fs.mkdirSync(path.join(dir, "half-written"));
		assert.deepEqual(flagsIn(dir), ["20261211-000000-f9", "20261212-000000-f1"]);
		fs.writeFileSync(path.join(dir, "20261212-000000-f1", "note.txt"), "the door is stuck\n");
		assert.equal(noteOf(path.join(dir, "20261212-000000-f1")), "the door is stuck");
		assert.equal(noteOf(path.join(dir, "20261211-000000-f9")), "");
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("knows a flag the Windows build saved", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flags-"));
	const savedBy = (exe: string) => {
		fs.writeFileSync(path.join(dir, "bundle.json"), JSON.stringify({ build: { exe } }));
		return savedOnWindows(dir);
	};
	try {
		assert.equal(savedBy("C:\\Users\\me\\r-interface.exe"), true);
		assert.equal(savedBy("/home/me/r-interface"), false);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { lockedWindowsRInterface, pruneUnused } from "./windows-r-interface.ts";

const entry = (platform: string, digit: string) => `[tools."github:Anime-Vanguards/r-interface"."platforms.${platform}"]
checksum = "sha256:${digit.repeat(64)}"
url = "https://example.com/${platform}.zip"
url_api = "https://api.example.com/${digit}"
`;

test("takes the Windows build mise.lock pins, not another platform's", () => {
	const lock = [entry("linux-x64", "a"), entry("windows-x64", "b"), entry("macos-arm64", "c")].join("\n");
	assert.deepEqual(lockedWindowsRInterface(lock), {
		url: "https://example.com/windows-x64.zip",
		sha256: "b".repeat(64),
	});
});

test("a lock without a Windows build pins none", () => {
	const lock = [entry("linux-x64", "a"), '[tools."other"."platforms.windows-x64"]\n'].join("\n");
	assert.equal(lockedWindowsRInterface(lock), undefined);
});

test("deletes the versions no game used for two weeks, and keeps the one in use and downloads under way", (t) => {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "r-interface-"));
	t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
	const now = Date.now();
	const day = 86_400_000;
	const made = (name: string, daysAgo: number) => {
		const dir = path.join(folder, name);
		fs.mkdirSync(dir);
		const time = new Date(now - daysAgo * day);
		fs.utimesSync(dir, time, time);
		return dir;
	};
	const using = made("current", 30);
	made("recent", 3);
	made("old", 15);
	made("old.1234", 15);
	pruneUnused(folder, using, now);
	assert.deepEqual(fs.readdirSync(folder).sort(), ["current", "old.1234", "recent"]);
	assert.equal(fs.statSync(using).mtimeMs, now);
});

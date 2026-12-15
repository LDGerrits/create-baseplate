import assert from "node:assert/strict";
import { test } from "node:test";
import { lockedWindowsRInterface } from "./windows-r-interface.ts";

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

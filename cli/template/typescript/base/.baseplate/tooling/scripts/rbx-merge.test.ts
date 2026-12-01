import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { diffsAsText, installRbxMerge, type Run } from "./rbx-merge.ts";

function fake(answers: Record<string, { status: number | null; stdout?: string }>) {
	const calls: string[][] = [];
	const run: Run = (command, args) => {
		calls.push([command, ...args]);
		const answer = answers[command] ?? { status: 0 };
		return { status: answer.status, stdout: answer.stdout ?? "", stderr: "" };
	};
	return { calls, run };
}

test("installs the diff and merge drivers with the tool's own path", () => {
	const { calls, run } = fake({ mise: { status: 0, stdout: "C:\\mise\\installs\\rbx-merge.exe\n" } });
	assert.equal(installRbxMerge(run), undefined);
	assert.deepEqual(calls.at(-1), [
		"C:/mise/installs/rbx-merge.exe",
		"install",
		"--driver-path",
		"C:/mise/installs/rbx-merge.exe",
	]);
});

test("does nothing outside a repository or without the tool", () => {
	const outside = fake({ git: { status: 128 } });
	assert.equal(installRbxMerge(outside.run), "no repository");
	assert.equal(outside.calls.length, 1);

	const missing = fake({ mise: { status: 1 } });
	assert.equal(installRbxMerge(missing.run), "no rbx-merge");
	assert.ok(!missing.calls.some((call) => call.includes("install")));
});

test("reports a failed install", () => {
	const { run } = fake({ mise: { status: 0, stdout: "/bin/rbx-merge" }, "/bin/rbx-merge": { status: 1 } });
	assert.equal(installRbxMerge(run), "failed");
});

test("the committed attributes mark Roblox files binary until a clone installs the drivers", () => {
	const attributes = fs.readFileSync(new URL("../../../.gitattributes", import.meta.url), "utf8").split(/\r?\n/);
	for (const extension of ["rbxl", "rbxlx", "rbxm", "rbxmx"]) {
		assert.ok(attributes.includes(`*.${extension} binary`), `*.${extension} is binary`);
	}
});

test("rbx-merge is a pinned tool, locked for each platform it ships for", () => {
	const mise = fs.readFileSync(new URL("../../../mise.toml", import.meta.url), "utf8");
	assert.match(mise, /^"github:kennethloeffler\/rbx-merge" = "\d+\.\d+\.\d+"$/m);
	const lock = fs.readFileSync(new URL("../../../mise.lock", import.meta.url), "utf8");
	for (const platform of ["linux-x64", "macos-arm64", "windows-x64"]) {
		assert.match(lock, new RegExp(`tools\\."github:kennethloeffler/rbx-merge"\\."platforms\\.${platform}"`));
	}
});

test("a model diffs as text only where its diff driver has a textconv", () => {
	const git =
		(attribute: string, textconv: string): Run =>
		(_command, args) =>
			args[0] === "check-attr"
				? { status: 0, stdout: `world/Map.rbxm: diff: ${attribute}\n`, stderr: "" }
				: { status: textconv === "" ? 1 : 0, stdout: textconv, stderr: "" };
	assert.equal(diffsAsText("world/Map.rbxm", git("rbxdom", "/bin/rbx-merge textconv\n")), true);
	assert.equal(diffsAsText("world/Map.rbxm", git("rbxdom", "")), false);
	assert.equal(diffsAsText("world/Map.rbxm", git("unset", "")), false, "the committed binary default");
	assert.equal(diffsAsText("world/Map.rbxm", git("unspecified", "")), false);
});

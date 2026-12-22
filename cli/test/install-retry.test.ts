import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { mismatchedDownloads, runMise } from "../src/domain/game/mise.ts";

function fakeMise(t: { after: (fn: () => void) => void }, failures: number, message: string) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-mise-"));
	const bad = path.join(dir, "tool.zip");
	fs.writeFileSync(bad, "garbled");
	const count = path.join(dir, "count");
	const script = [
		"#!/bin/sh",
		`n=$(cat "${count}" 2>/dev/null || echo 0); n=$((n + 1)); echo $n > "${count}"`,
		`if [ $n -le ${failures} ]; then echo "${message.replaceAll("FILE", bad)}" >&2; exit 1; fi`,
		"exit 0",
	].join("\n");
	fs.writeFileSync(path.join(dir, "mise"), script, { mode: 0o755 });
	const saved = process.env.PATH;
	process.env.PATH = `${dir}${path.delimiter}${saved ?? ""}`;
	t.after(() => {
		process.env.PATH = saved;
		fs.rmSync(dir, { recursive: true, force: true });
	});
	return { dir, bad, runs: () => Number(fs.readFileSync(count, "utf8")) };
}

const noWait = async () => {};

test("runMise runs a step again after a download fails its checksum, without the bad download", {
	skip: process.platform === "win32",
}, async (t) => {
	const mise = fakeMise(t, 1, "Checksum mismatch for file FILE:\nExpected: sha256:aa\nActual:   sha256:bb");
	assert.equal(await runMise(["install"], mise.dir, noWait), undefined);
	assert.equal(mise.runs(), 2);
	assert.equal(fs.existsSync(mise.bad), false);
});

test("runMise gives up after three tries and returns the last error", {
	skip: process.platform === "win32",
}, async (t) => {
	const mise = fakeMise(t, 5, "failed to resolve x: lock-time provenance verification failed");
	assert.match((await runMise(["lock"], mise.dir, noWait)) ?? "", /provenance/);
	assert.equal(mise.runs(), 3);
});

test("runMise doesn't run a step again that failed for another reason", {
	skip: process.platform === "win32",
}, async (t) => {
	const mise = fakeMise(t, 1, "mise ERROR task failed: lint");
	assert.match((await runMise(["run", "install"], mise.dir, noWait)) ?? "", /task failed/);
	assert.equal(mise.runs(), 1);
});

test("runMise doesn't run a step again that found no network, and says so in place of mise's log", {
	skip: process.platform === "win32",
}, async (t) => {
	const refused = "error sending request: client error (Connect): tcp connect error";
	const mise = fakeMise(t, 5, `mise ERROR Failed to install tools: a, b\n\na: ${refused}\n\nb: ${refused}`);
	const error = (await runMise(["install"], mise.dir, noWait)) ?? "";
	assert.equal(mise.runs(), 1);
	assert.deepEqual(error.split("\n").slice(1), [`a: ${refused}`]);
	assert.match(error, /couldn't reach the network/);
});

test("mismatchedDownloads finds every file mise names", () => {
	const output = [
		"aqua:x@1: Checksum mismatch for file ~/.local/share/mise/downloads/x/1/x.zip:",
		"Expected: sha256:aa",
		"github:y@2: Checksum mismatch for file /home/me/.local/share/mise/downloads/y/2/y.zip:",
	].join("\n");
	assert.deepEqual(mismatchedDownloads(output), [
		"~/.local/share/mise/downloads/x/1/x.zip",
		"/home/me/.local/share/mise/downloads/y/2/y.zip",
	]);
});

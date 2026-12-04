import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { type UpdateDeps, updateNotice } from "./updates.ts";

const DAY = 24 * 60 * 60 * 1000;
const temps: string[] = [];
after(() => {
	for (const dir of temps) fs.rmSync(dir, { recursive: true, force: true });
});

/** A game on create-baseplate 0.3.0, without Renovate, on a machine where npm says `latest`. */
function setup(latest: string | Error = "0.4.0", over: Partial<UpdateDeps> = {}) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "updates-"));
	temps.push(root);
	fs.mkdirSync(path.join(root, ".baseplate"));
	fs.mkdirSync(path.join(root, ".git"));
	fs.writeFileSync(path.join(root, ".baseplate", "project.json"), '{\n\t"version": "0.3.0"\n}\n');
	let fetches = 0;
	let now = Date.UTC(2026, 11, 2);
	const deps: UpdateDeps = {
		env: {},
		now: () => now,
		latest: async () => {
			fetches++;
			if (latest instanceof Error) throw latest;
			return latest;
		},
		git: (args) => (args.includes("--git-common-dir") ? ".git\n" : ""),
		...over,
	};
	return { root, deps, fetches: () => fetches, later: (ms: number) => (now += ms) };
}

test("says when a newer create-baseplate is out, and how to move the game to it", async () => {
	const { root, deps } = setup();
	const notice = await updateNotice(root, deps);
	assert.match(notice ?? "", /create-baseplate 0\.4\.0 is out.*0\.3\.0.*pnpm dlx create-baseplate@latest upgrade/);
});

test("says nothing in CI, when turned off, or where the game is on the latest", async () => {
	for (const env of [{ CI: "true" }, { GITHUB_ACTIONS: "true" }, { BASEPLATE_NO_UPDATE_CHECK: "1" }]) {
		const { root, deps, fetches } = setup("0.4.0", { env });
		assert.equal(await updateNotice(root, deps), undefined, JSON.stringify(env));
		assert.equal(fetches(), 0, "doesn't ask npm");
	}
	const same = setup("0.3.0");
	assert.equal(await updateNotice(same.root, same.deps), undefined);
	const older = setup("0.2.9");
	assert.equal(await updateNotice(older.root, older.deps), undefined);
});

test("says nothing where Renovate runs: it opens the update itself", async () => {
	const committed = setup("0.4.0", { git: (args) => (args.includes("log") ? "abc123\n" : "") });
	assert.equal(await updateNotice(committed.root, committed.deps), undefined);
	const branched = setup("0.4.0", { git: (args) => (args.includes("branch") ? "  origin/renovate/x\n" : "") });
	assert.equal(await updateNotice(branched.root, branched.deps), undefined);
	const configured = setup();
	fs.mkdirSync(path.join(configured.root, ".github"));
	fs.writeFileSync(path.join(configured.root, ".github", "renovate.json"), "{}\n");
	assert.match((await updateNotice(configured.root, configured.deps)) ?? "", /0\.4\.0 is out/, "set up, but never ran");
});

test("asks npm at most once a day, and says nothing offline or before the package is published", async () => {
	const { root, deps, fetches, later } = setup();
	await updateNotice(root, deps);
	await updateNotice(root, deps);
	assert.equal(fetches(), 1);
	later(DAY + 1);
	await updateNotice(root, deps);
	assert.equal(fetches(), 2);
	const offline = setup(new Error("getaddrinfo ENOTFOUND"));
	assert.equal(await updateNotice(offline.root, offline.deps), undefined);
	await updateNotice(offline.root, offline.deps);
	assert.equal(offline.fetches(), 1, "not again at once");
	offline.later(60 * 60 * 1000 + 1);
	await updateNotice(offline.root, offline.deps);
	assert.equal(offline.fetches(), 2, "again an hour later, not a day");
});

test("once: tells the agent of a version once a day, and again when a newer one comes", async () => {
	const { root, deps, later } = setup();
	assert.match((await updateNotice(root, deps, { once: true })) ?? "", /0\.4\.0/);
	assert.equal(await updateNotice(root, deps, { once: true }), undefined);
	assert.match((await updateNotice(root, deps)) ?? "", /0\.4\.0/, "doctor says it every time");
	later(DAY + 1);
	assert.match((await updateNotice(root, deps, { once: true })) ?? "", /0\.4\.0/);
});

test("the session-start hook asks the agent to tell the user, once a day", async () => {
	const { sessionNotice } = await import("../hooks/update-notice.ts");
	const { root, deps } = setup();
	assert.match((await sessionNotice(root, deps)) ?? "", /^Tell the user, briefly: create-baseplate 0\.4\.0 is out/);
	assert.equal(await sessionNotice(root, deps), undefined);
});

test("a release is newer than its prerelease, and a later prerelease than an earlier one", async () => {
	const { isNewer } = await import("./updates.ts");
	assert.ok(isNewer("0.4.0", "0.4.0-rc.1"));
	assert.ok(!isNewer("0.4.0-rc.1", "0.4.0"));
	assert.ok(isNewer("0.4.0-rc.10", "0.4.0-rc.9"));
	assert.ok(isNewer("0.10.0", "0.9.9"));
	assert.ok(!isNewer("0.4.0", "0.4.0"));
});

test("outside a git repository, the agent isn't told: there's nowhere to remember it was", async () => {
	const { root, deps } = setup("0.4.0", { git: () => "" });
	assert.equal(await updateNotice(root, deps, { once: true }), undefined);
	assert.match((await updateNotice(root, deps)) ?? "", /0\.4\.0 is out/);
});

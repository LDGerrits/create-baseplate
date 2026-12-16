import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { announceUpdate, highlights, type UpdateDeps, updateNotice } from "./updates.ts";

const DAY = 24 * 60 * 60 * 1000;
const CHANGELOG = [
	"# create-baseplate",
	"## 0.4.0",
	"### Minor Changes",
	"- abc1234: The tests run with physics. More about it.",
	"- bcd2345: Upgrade says what changed.",
	"### Patch Changes",
	"- cde3456: A fix nobody needs to hear about.",
	"## 0.3.1",
	"### Minor Changes",
	"- def4567: Doctor checks Studio.",
	"- ef05678: Play says what it left out.",
	"## 0.3.0",
	"### Minor Changes",
	"- 0123abc: Already in the game.",
	"",
].join("\n\n");
const temps: string[] = [];
after(() => {
	for (const dir of temps) fs.rmSync(dir, { recursive: true, force: true });
});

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
		changelog: async () => CHANGELOG,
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
	assert.match((await updateNotice(root, deps, { once: "agent" })) ?? "", /0\.4\.0/);
	assert.equal(await updateNotice(root, deps, { once: "agent" }), undefined);
	assert.match((await updateNotice(root, deps)) ?? "", /0\.4\.0/, "doctor says it every time");
	later(DAY + 1);
	assert.match((await updateNotice(root, deps, { once: "agent" })) ?? "", /0\.4\.0/);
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
	assert.equal(await updateNotice(root, deps, { once: "agent" }), undefined);
	assert.match((await updateNotice(root, deps)) ?? "", /0\.4\.0 is out/);
});

test("the news is the first sentence of each major and minor change since the game's version, newest first", () => {
	assert.deepEqual(highlights(CHANGELOG, "0.3.0", "0.4.0"), [
		"The tests run with physics.",
		"Upgrade says what changed.",
		"Doctor checks Studio.",
		"Play says what it left out.",
	]);
	assert.deepEqual(highlights(CHANGELOG, "0.3.1", "0.4.0").length, 2);
});

test("the agent's notice lists three changes and counts the rest; without the changelog it still says there's an update", async () => {
	const { root, deps } = setup();
	const notice = (await updateNotice(root, deps)) ?? "";
	assert.match(
		notice,
		/What's new:\n- The tests run with physics\.\n- Upgrade says what changed\.\n- Doctor checks Studio\.\n- and 1 more$/,
	);
	const offline = setup("0.4.0", {
		changelog: async () => {
			throw new Error("offline");
		},
	});
	const plain = (await updateNotice(offline.root, offline.deps)) ?? "";
	assert.match(plain, /0\.4\.0 is out/);
	assert.doesNotMatch(plain, /What's new/);
});

test("mise run dev tells the person once a day, apart from the agent, and never fails", async () => {
	const { root, deps, later } = setup();
	const said: string[] = [];
	await announceUpdate(root, (text) => said.push(text), deps);
	await announceUpdate(root, (text) => said.push(text), deps);
	assert.equal(said.length, 1);
	assert.match(
		said[0] ?? "",
		/^↑ create-baseplate 0\.4\.0 is out; this game is on 0\.3\.0\.\n  What's new:\n  - The tests run with physics\./,
	);
	assert.match(said[0] ?? "", /ask your agent to update Baseplate, or run pnpm dlx create-baseplate@latest upgrade/);
	assert.match((await updateNotice(root, deps, { once: "agent" })) ?? "", /0\.4\.0/, "the agent is told too");
	later(DAY + 1);
	await announceUpdate(root, (text) => said.push(text), deps);
	assert.equal(said.length, 2);
	const broken = setup("0.4.0", {
		git: () => {
			throw new Error("no git");
		},
	});
	await announceUpdate(broken.root, () => assert.fail("nothing to say"), broken.deps);
});

test("the session notice reaches each agent tool the way it reads context", async () => {
	const { sessionOutput } = await import("../hooks/update-notice.ts");
	assert.equal(sessionOutput("claude", "hi"), "hi");
	assert.equal(sessionOutput("codex", "hi"), "hi");
	assert.deepEqual(JSON.parse(sessionOutput("gemini", "hi")), {
		hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: "hi" },
	});
	assert.deepEqual(JSON.parse(sessionOutput("cursor", "hi")), { additional_context: "hi" });
	assert.deepEqual(JSON.parse(sessionOutput("copilot", "hi")), { additionalContext: "hi" });
});

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
	ask,
	changedFiles,
	fixable,
	type Linted,
	type ServeOptions,
	serve,
	snapshot,
	socketPath,
} from "./eslint-server.ts";

async function inProject(body: (root: string) => Promise<void>) {
	const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "eslint-server-")));
	fs.mkdirSync(path.join(root, "src"));
	fs.writeFileSync(path.join(root, "src/a.ts"), "1");
	fs.writeFileSync(path.join(root, "src/b.ts"), "1");
	fs.writeFileSync(path.join(root, "eslint.config.ts"), "1");
	const socket = socketPath(root);
	try {
		await body(root);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
		if (process.platform !== "win32") fs.rmSync(socket, { force: true });
	}
}

const problem = (file: string): Linted => ({
	filePath: file,
	messages: [{ line: 1, ruleId: "x/y", message: "no" }],
});

function start(root: string, options: Partial<ServeOptions> = {}) {
	const calls: string[][] = [];
	const linter = async (files: string[]) => {
		calls.push(files);
		return { results: files.map(problem), fixed: ["x/fixed"] };
	};
	let listening!: () => void;
	const up = new Promise<void>((resolve) => {
		listening = resolve;
	});
	const stopped = serve({ root, linter, idleMs: 60_000, onListening: listening, ...options });
	/** Makes the server stale, which stops it at once: waiting for it to be idle takes long, or is over too soon on a busy machine. */
	const stop = async () => {
		fs.writeFileSync(path.join(root, "eslint.config.ts"), "changed, and longer");
		assert.deepEqual(await ask(root, ["src/a.ts"]), { stale: true });
		await stopped;
	};
	return { calls, up, stopped, stop };
}

test("answers requests from one linter, so ESLint loads once", async () => {
	await inProject(async (root) => {
		const server = start(root);
		await server.up;
		const first = await ask(root, ["src/a.ts"]);
		const second = await ask(root, ["src/b.ts"]);
		assert.deepEqual(first, { results: [problem("src/a.ts")], fixed: ["x/fixed"] });
		assert.deepEqual(second, { results: [problem("src/b.ts")], fixed: ["x/fixed"] });
		assert.deepEqual(server.calls, [["src/a.ts"], ["src/b.ts"]]);
		await server.stop();
	});
});

test("lints one request at a time, each with its own fixes", async () => {
	await inProject(async (root) => {
		const seen: [string, boolean][] = [];
		let running = 0;
		const linter = async (files: string[], check: boolean) => {
			running++;
			assert.equal(running, 1);
			await new Promise((wait) => setTimeout(wait, 50));
			seen.push([files[0] ?? "", check]);
			running--;
			return { results: files.map(problem), fixed: [] };
		};
		const server = start(root, { linter });
		await server.up;
		await Promise.all([ask(root, ["src/a.ts"]), ask(root, ["src"], undefined, true)]);
		assert.deepEqual(seen.toSorted(), [
			["src/a.ts", false],
			["src/a.ts", true],
		]);
		await server.stop();
	});
});

test("an edit made while a check lints is answered before the check ends", async () => {
	await inProject(async (root) => {
		for (let at = 0; at < 40; at++) fs.writeFileSync(path.join(root, `src/f${at}.ts`), "1");
		const linted: [number, boolean][] = [];
		let checking = () => {};
		const started = new Promise<void>((resolve) => {
			checking = resolve;
		});
		const linter = async (files: string[], check: boolean) => {
			checking();
			await new Promise((wait) => setTimeout(wait, 100));
			linted.push([files.length, check]);
			// The check's fix of one of its files is no reason to call the edit's answer stale.
			if (check) fs.appendFileSync(path.join(root, files[0] ?? ""), "fixed");
			return { results: files.map(problem), fixed: check ? ["x/fixed"] : [] };
		};
		const server = start(root, { linter });
		await server.up;
		const check = ask(root, ["src"], undefined, true);
		await started;
		fs.writeFileSync(path.join(root, "src/f39.ts"), "changed, and longer");
		assert.deepEqual(await ask(root, ["src/f39.ts"]), { results: [problem("src/f39.ts")], fixed: [] });
		assert.ok(linted.length < 5, `the edit waited for ${linted.length - 1} of the check's 5 groups`);
		const all = await check;
		assert.ok(all !== undefined && "results" in all);
		assert.equal(new Set(all.results.map(({ filePath }) => filePath)).size, 42);
		assert.deepEqual(all.fixed, ["x/fixed"]);
		assert.ok("results" in ((await ask(root, ["src/a.ts"])) ?? {}), "nothing the check covered is stale after it");
		await server.stop();
	});
});

test("only the check fixes an import used only as a type", () => {
	assert.equal(fixable("@typescript-eslint/consistent-type-imports", true), true);
	assert.equal(fixable("@typescript-eslint/consistent-type-imports", false), false);
	assert.equal(fixable("@typescript-eslint/no-unused-vars", true), false);
	assert.equal(fixable("roblox-ts/no-user-defined-lua-tuple", true), false);
	assert.equal(fixable(null, false), true);
});

test("an edit to the requested file, even one the lint itself fixed, is no reason to restart", async () => {
	await inProject(async (root) => {
		const server = start(root);
		await server.up;
		fs.writeFileSync(path.join(root, "src/a.ts"), "22");
		assert.ok("results" in ((await ask(root, ["src/a.ts"])) ?? {}));
		fs.writeFileSync(path.join(root, "src/a.ts"), "333");
		assert.ok("results" in ((await ask(root, ["src/a.ts"])) ?? {}));
		await server.stop();
	});
});

test("replies stale and stops when anything but the requested files changed", async () => {
	for (const change of ["src/b.ts", "eslint.config.ts", "pnpm-lock.yaml", "src/new.ts"]) {
		await inProject(async (root) => {
			const server = start(root);
			await server.up;
			fs.writeFileSync(path.join(root, change), "changed, and longer");
			assert.deepEqual(await ask(root, ["src/a.ts"]), { stale: true }, change);
			await server.stopped;
			assert.equal(server.calls.length, 0);
			assert.equal(await ask(root, ["src/a.ts"]), undefined);
		});
	}
});

test("a folder asked for covers the changes in it, not the config", async () => {
	await inProject(async (root) => {
		const server = start(root);
		await server.up;
		fs.writeFileSync(path.join(root, "src/b.ts"), "changed, and longer");
		assert.ok("results" in ((await ask(root, ["src"])) ?? {}), "a change under src/");
		fs.writeFileSync(path.join(root, "eslint.config.ts"), "changed, and longer");
		assert.deepEqual(await ask(root, ["src"]), { stale: true }, "the config");
		await server.stopped;
	});
});

test("stops after idle, leaving no socket behind", async () => {
	await inProject(async (root) => {
		const server = start(root, { idleMs: 100 });
		await server.up;
		await server.stopped;
		assert.equal(await ask(root, ["src/a.ts"]), undefined);
		if (process.platform !== "win32") assert.equal(fs.existsSync(socketPath(root)), false);
	});
});

test("a request with no server answers at once with nothing", async () => {
	await inProject(async (root) => {
		const started = Date.now();
		assert.equal(await ask(root, ["src/a.ts"]), undefined);
		assert.ok(Date.now() - started < 10_000);
	});
});

test("takes over the socket a crashed server left behind", { skip: process.platform === "win32" }, async () => {
	await inProject(async (root) => {
		fs.writeFileSync(socketPath(root), "");
		const server = start(root);
		await server.up;
		assert.ok("results" in ((await ask(root, ["src/a.ts"])) ?? {}));
		await server.stop();
	});
});

test("a server that stops leaves the socket of the one that replaced it", {
	skip: process.platform === "win32",
}, async () => {
	await inProject(async (root) => {
		const old = start(root, { idleMs: 300 });
		await old.up;
		fs.rmSync(socketPath(root));
		const replacement = start(root);
		await replacement.up;
		await old.stopped;
		assert.ok("results" in ((await ask(root, ["src/a.ts"])) ?? {}), "the replacement still answers");
		await replacement.stop();
	});
});

test("a linter that throws is reported, and the server carries on", async () => {
	await inProject(async (root) => {
		let first = true;
		const server = start(root, {
			linter: async (files) => {
				if (first) {
					first = false;
					throw new Error("boom");
				}
				return { results: files.map(problem), fixed: [] };
			},
		});
		await server.up;
		assert.deepEqual(await ask(root, ["src/a.ts"]), { error: "boom" });
		assert.ok("results" in ((await ask(root, ["src/a.ts"])) ?? {}));
		await server.stop();
	});
});

test("a snapshot sees sources, the config and the tooling modules it imports, and not build output", async () => {
	await inProject(async (root) => {
		for (const [file, text] of [
			[".baseplate/tooling/lib/sides.ts", "x"],
			[".baseplate/tooling/scripts/other.ts", "x"],
			["out/a.luau", "x"],
			["node_modules/p/index.ts", "x"],
			["projects/lobby/src/x.ts", "x"],
			["projects/lobby/world/y.json", "x"],
			["src/image.png", "x"],
		] as const) {
			fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
			fs.writeFileSync(path.join(root, file), text);
		}
		assert.deepEqual(
			[...snapshot(root).keys()].sort(),
			["eslint.config.ts", "projects/lobby/src/x.ts", ".baseplate/tooling/lib/sides.ts", "src/a.ts", "src/b.ts"].sort(),
		);
		const before = snapshot(root);
		fs.writeFileSync(path.join(root, "src/a.ts"), "changed, and longer");
		assert.deepEqual(changedFiles(before, snapshot(root)), ["src/a.ts"]);
	});
});

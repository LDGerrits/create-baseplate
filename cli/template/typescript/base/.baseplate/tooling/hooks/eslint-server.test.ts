import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
	ask,
	changedFiles,
	type Fixes,
	fixable,
	type Linted,
	type ServeOptions,
	serve,
	serversAtOnce,
	snapshots,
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
		return { results: files.map(problem), fixed: ["x/fixed"], rewrote: [], further: [] };
	};
	const refreshed: string[][] = [];
	const refresh = async (files: string[]) => {
		refreshed.push(files);
		return true;
	};
	let listening!: () => void;
	const up = new Promise<void>((resolve) => {
		listening = resolve;
	});
	const stopped = serve({
		root,
		linter,
		refresh,
		idleMs: 60_000,
		onListening: listening,
		seats: path.join(root, "seats"),
		...options,
	});
	/** Makes the server stale, which stops it at once: waiting for it to be idle takes long, or is over too soon on a busy machine. */
	const stop = async () => {
		fs.writeFileSync(path.join(root, "eslint.config.ts"), "changed, and longer");
		assert.deepEqual(await ask(root, ["src/a.ts"]), { stale: true });
		await stopped;
	};
	return { calls, refreshed, up, stopped, stop };
}

test("answers requests from one linter, so ESLint loads once", async () => {
	await inProject(async (root) => {
		const server = start(root);
		await server.up;
		const first = await ask(root, ["src/a.ts"]);
		const second = await ask(root, ["src/b.ts"]);
		assert.deepEqual(first, { results: [problem("src/a.ts")], fixed: ["x/fixed"], rewrote: [], further: [] });
		assert.deepEqual(second, { results: [problem("src/b.ts")], fixed: ["x/fixed"], rewrote: [], further: [] });
		assert.deepEqual(server.calls, [["src/a.ts"], ["src/b.ts"]]);
		await server.stop();
	});
});

test("lints one request at a time, each with its own fixes", async () => {
	await inProject(async (root) => {
		const seen: [string, Fixes][] = [];
		let running = 0;
		const linter = async (files: string[], fixes: Fixes) => {
			running++;
			assert.equal(running, 1);
			await new Promise((wait) => setTimeout(wait, 50));
			seen.push([files[0] ?? "", fixes]);
			running--;
			return { results: files.map(problem), fixed: [], rewrote: [], further: [] };
		};
		const server = start(root, { linter });
		await server.up;
		await Promise.all([ask(root, ["src/a.ts"]), ask(root, ["src"], undefined, { fixes: "check" })]);
		assert.deepEqual(seen.toSorted(), [
			["src/a.ts", "check"],
			["src/a.ts", "edit"],
		]);
		await server.stop();
	});
});

test("an edit made while a check lints is answered before the check ends", async () => {
	await inProject(async (root) => {
		for (let at = 0; at < 40; at++) fs.writeFileSync(path.join(root, `src/f${at}.ts`), "1");
		const linted: [number, Fixes][] = [];
		let checking = () => {};
		const started = new Promise<void>((resolve) => {
			checking = resolve;
		});
		const linter = async (files: string[], fixes: Fixes) => {
			checking();
			await new Promise((wait) => setTimeout(wait, 100));
			linted.push([files.length, fixes]);
			// The check's fix of one of its files is no reason to call the edit's answer stale.
			if (fixes === "check") fs.appendFileSync(path.join(root, files[0] ?? ""), "fixed");
			return {
				results: files.map(problem),
				fixed: fixes === "check" ? ["x/fixed"] : [],
				rewrote: fixes === "check" ? [path.join(root, files[0] ?? "")] : [],
				further: [],
			};
		};
		const server = start(root, { linter });
		await server.up;
		const check = ask(root, ["src"], undefined, { fixes: "check" });
		await started;
		fs.writeFileSync(path.join(root, "src/f39.ts"), "changed, and longer");
		assert.deepEqual(await ask(root, ["src/f39.ts"]), {
			results: [problem("src/f39.ts")],
			fixed: [],
			rewrote: [],
			further: [],
		});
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

test("takes in a change to another source file, once, before it lints", async () => {
	await inProject(async (root) => {
		const server = start(root);
		await server.up;
		fs.writeFileSync(path.join(root, "src/b.ts"), "changed, and longer");
		assert.ok("results" in ((await ask(root, ["src/a.ts"])) ?? {}));
		assert.ok("results" in ((await ask(root, ["src/a.ts"])) ?? {}));
		fs.writeFileSync(path.join(root, "src/a.ts"), "changed too");
		fs.writeFileSync(path.join(root, "src/b.ts"), "and changed again");
		assert.ok("results" in ((await ask(root, ["src/a.ts", "src/b.ts"])) ?? {}));
		assert.deepEqual(server.refreshed, [["src/b.ts"], ["src/a.ts", "src/b.ts"]]);
		await server.stop();
	});
});

test("a file written while it is linted is taken in at the next request", async () => {
	await inProject(async (root) => {
		let write = true;
		const server = start(root, {
			linter: async (files) => {
				if (write) fs.writeFileSync(path.join(root, "src/a.ts"), "someone else's");
				write = false;
				return { results: files.map(problem), fixed: [], rewrote: [], further: [] };
			},
		});
		await server.up;
		await ask(root, ["src/a.ts"]);
		await ask(root, ["src/b.ts"]);
		assert.deepEqual(server.refreshed, [["src/a.ts"]]);
		await server.stop();
	});
});

test("replies stale and stops when it can't take in what changed", async () => {
	const changes: [string, Partial<ServeOptions>?][] = [
		["eslint.config.ts"],
		["package.json"],
		["pnpm-lock.yaml"],
		["src/new.ts"],
		["src/b.ts", { refresh: async () => false }],
	];
	for (const [change, options] of changes) {
		await inProject(async (root) => {
			fs.writeFileSync(path.join(root, "package.json"), "{}");
			const server = start(root, options);
			await server.up;
			fs.writeFileSync(path.join(root, change), "changed, and longer");
			assert.deepEqual(await ask(root, ["src/a.ts"]), { stale: true }, change);
			await server.stopped;
			assert.equal(server.calls.length, 0);
			assert.equal(await ask(root, ["src/a.ts"]), undefined);
		});
	}
	await inProject(async (root) => {
		const server = start(root);
		await server.up;
		fs.rmSync(path.join(root, "src/b.ts"));
		assert.deepEqual(await ask(root, ["src/a.ts"]), { stale: true }, "a file that is gone");
		await server.stopped;
	});
});

test("stays through what the compiler and the tasks write at the root", async () => {
	await inProject(async (root) => {
		const server = start(root);
		await server.up;
		for (const file of [
			"flamework.build",
			"sourcemap.json",
			"game.project.json",
			"tsconfig.tsbuildinfo",
			"README.md",
		]) {
			fs.writeFileSync(path.join(root, file), '{ "tree": {} }');
			assert.ok("results" in ((await ask(root, ["src/a.ts"])) ?? {}), file);
		}
		fs.writeFileSync(path.join(root, "eslint.config.ts"), "1");
		assert.ok("results" in ((await ask(root, ["src/a.ts"])) ?? {}), "the config, written again as it was");
		await server.stop();
	});
});

test("a folder asked for covers the changes in it, not the config", async () => {
	await inProject(async (root) => {
		const server = start(root);
		await server.up;
		fs.writeFileSync(path.join(root, "src/new.ts"), "changed, and longer");
		assert.ok("results" in ((await ask(root, ["src"])) ?? {}), "a change under src/");
		assert.deepEqual(server.refreshed, [["src/new.ts"]]);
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
				return { results: files.map(problem), fixed: [], rewrote: [], further: [] };
			},
		});
		await server.up;
		assert.deepEqual(await ask(root, ["src/a.ts"]), { error: "boom" });
		assert.ok("results" in ((await ask(root, ["src/a.ts"])) ?? {}));
		await server.stop();
	});
});

test("a snapshot sees sources, the config, the sides and the tooling the config imports, and not build output", async () => {
	await inProject(async (root) => {
		const write = (file: string, text: string) => {
			fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
			fs.writeFileSync(path.join(root, file), text);
		};
		for (const file of [
			".baseplate/tooling/lib/sides.ts",
			".baseplate/tooling/lib/sides.test.ts",
			".baseplate/tooling/scripts/other.ts",
			"out/a.luau",
			"node_modules/p/index.ts",
			"projects/lobby/src/x.ts",
			"projects/lobby/world/y.json",
			"src/image.png",
		])
			write(file, "x");
		const snapshot = snapshots(root);
		const before = snapshot();
		assert.deepEqual(
			[...before.keys()].sort(),
			[
				"eslint.config.ts",
				"projects/lobby/src/x.ts",
				".baseplate/tooling/lib/sides.ts",
				"src/a.ts",
				"src/b.ts",
				"the sides",
			].sort(),
		);
		write("src/a.ts", "changed, and longer");
		assert.deepEqual(changedFiles(before, snapshot()), ["src/a.ts"]);
		write("default.project.json", '{ "tree": { "ServerScriptService": { "$path": "src" } } }');
		assert.deepEqual(changedFiles(before, snapshot()), ["src/a.ts", "the sides"]);
	});
});

test("the server used longest ago makes room for a new one", async () => {
	await inProject(async (one) => {
		await inProject(async (two) => {
			await inProject(async (three) => {
				const options = { seats: path.join(one, "seats"), most: 2 };
				const first = start(one, options);
				await first.up;
				const second = start(two, options);
				await second.up;
				await new Promise((wait) => setTimeout(wait, 20));
				assert.ok("results" in ((await ask(one, ["src/a.ts"])) ?? {}), "two have room");
				const third = start(three, options);
				await third.up;
				await second.stopped;
				for (const [root, server] of [
					[one, first],
					[three, third],
				] as const) {
					assert.ok("results" in ((await ask(root, ["src/a.ts"])) ?? {}));
					await server.stop();
				}
			});
		});
	});
	assert.equal(serversAtOnce(24 * 1024 ** 3), 8);
	assert.equal(serversAtOnce(4 * 1024 ** 3), 2);
});

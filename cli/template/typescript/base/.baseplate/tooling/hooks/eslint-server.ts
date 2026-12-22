import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { gameModel } from "../lib/game.ts";

interface Request {
	files: string[];
	check?: boolean;
}

export interface Linted {
	filePath: string;
	messages: { line: number; ruleId: string | null; message: string; fatal?: boolean }[];
}

/** What ESLint found, and the rules whose fixes it applied. */
export interface Lint {
	results: Linted[];
	fixed: string[];
}

export type Reply = Lint | { stale: true } | { error: string };

type Linter = (files: string[], check: boolean) => Promise<Lint>;

const UNFIXED_ON_EDIT = new Set([
	"@typescript-eslint/no-unused-vars",
	"prefer-const",
	"@typescript-eslint/consistent-type-imports",
	// Its fix turns `$tuple(...)` and `LuaTuple<...>` into a plain array, which no longer compiles where a
	// Roblox API wants a tuple, such as the transform of `UpdateAsync`.
	"roblox-ts/no-user-defined-lua-tuple",
]);

const UNFIXED_BY_CHECK = new Set(
	[...UNFIXED_ON_EDIT].filter((rule) => rule !== "@typescript-eslint/consistent-type-imports"),
);

export const fixable = (ruleId: string | null, check: boolean) =>
	ruleId === null || !(check ? UNFIXED_BY_CHECK : UNFIXED_ON_EDIT).has(ruleId);

/** ESLint in this process: `lint` applies the fixes that an edit, or the check, may make. */
export async function createLinter() {
	const { ESLint } = await import("eslint");
	let byCheck = false;
	let fixed = new Set<string>();
	const eslint = new ESLint({
		fix: ({ ruleId }) => {
			const apply = fixable(ruleId, byCheck);
			if (apply && ruleId !== null) fixed.add(ruleId);
			return apply;
		},
		warnIgnored: false,
	});
	const lint: Linter = async (files, check) => {
		byCheck = check;
		fixed = new Set();
		const results = await eslint.lintFiles(files);
		await ESLint.outputFixes(results);
		return {
			results: results.map(({ filePath, messages }) => ({
				filePath,
				messages: messages.map(({ line, ruleId, message, fatal }) => ({ line, ruleId, message, fatal })),
			})),
			fixed: [...fixed],
		};
	};
	return { lint, load: (file: string): Promise<unknown> => eslint.calculateConfigForFile(file) };
}

const IDLE_MS = 10 * 60 * 1000;
// Longer than the edit hook lives: its own time limit ends the wait, and the server goes on for the next edit.
const ANSWER_MS = 30_000;

export function socketPath(root: string): string {
	const id = createHash("sha256")
		.update(fs.realpathSync(root))
		.update(String(os.userInfo().uid))
		.digest("hex")
		.slice(0, 16);
	return process.platform === "win32"
		? `\\\\.\\pipe\\baseplate-eslint-${id}`
		: path.join(os.tmpdir(), `baseplate-eslint-${id}.sock`);
}

/** Whether a server listens there. */
const answers = (where: string) =>
	new Promise<boolean>((resolve) => {
		const probe = net.connect(where);
		probe.on("connect", () => {
			probe.destroy();
			resolve(true);
		});
		probe.on("error", () => resolve(false));
	});

const SKIPPED_FOLDERS = new Set(["node_modules", "out", "build", "include", ".git", "world"]);
const SOURCE = /\.(?:[cm]?[jt]sx?|json5?|jsonc?)$/;

export function snapshot(root: string): Map<string, string> {
	const seen = new Map<string, string>();
	const note = (file: string) => {
		try {
			const stat = fs.statSync(path.join(root, file));
			seen.set(file, `${stat.mtimeMs}:${stat.size}`);
		} catch {}
	};
	const walk = (folder: string) => {
		let entries: fs.Dirent[];
		try {
			entries = fs.readdirSync(path.join(root, folder), { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			const file = folder === "" ? entry.name : `${folder}/${entry.name}`;
			if (entry.isDirectory()) {
				if (!SKIPPED_FOLDERS.has(entry.name) && folder !== "") walk(file);
			} else if (folder === "" || SOURCE.test(entry.name)) note(file);
		}
	};
	walk("");
	walk("src");
	walk("projects");
	for (const folder of gameModel(root).roots) walk(folder);
	note(".baseplate/tooling/lib/game.ts");
	note(".baseplate/tooling/lib/rules.ts");
	note(".baseplate/tooling/lib/code.ts");
	note(".baseplate/tooling/lib/sides.ts");
	note(".baseplate/tooling/lib/side-apis.ts");
	return seen;
}

export function changedFiles(before: Map<string, string>, after: Map<string, string>): string[] {
	return [...new Set([...before.keys(), ...after.keys()])].filter((file) => before.get(file) !== after.get(file));
}

const GROUP = 10;

/** Every source file in these folders, a few at a time; ESLint leaves out those its config ignores. */
function groupsOf(root: string, folders: string[]): string[][] {
	const files = folders.flatMap((folder) =>
		fs
			.readdirSync(path.join(root, folder), { recursive: true, encoding: "utf8" })
			.filter((file) => SOURCE.test(file) && fs.statSync(path.join(root, folder, file)).isFile())
			.map((file) => `${folder}/${file.split(path.sep).join("/")}`)
			.sort(),
	);
	return Array.from({ length: Math.ceil(files.length / GROUP) }, (_, at) => files.slice(at * GROUP, (at + 1) * GROUP));
}

export interface ServeOptions {
	root: string;
	linter: Linter;
	idleMs?: number;
	onListening?: () => void;
}

export async function serve({ root, linter, idleMs = IDLE_MS, onListening }: ServeOptions): Promise<void> {
	const where = socketPath(root);
	let seen = snapshot(root);
	let idle: NodeJS.Timeout | undefined;
	let busy = false;
	let queue: Promise<unknown> = Promise.resolve();
	// The socket file this server made. A new server can take the path once this one has replied
	// stale or lost its file, and Node's server.close() unlinks the path whoever's socket is there,
	// so a server whose socket was replaced leaves without closing its handle.
	let own: fs.Stats | undefined;
	const ownsSocket = () => {
		if (process.platform === "win32" || own === undefined) return true;
		try {
			const now = fs.statSync(where);
			return now.ino === own.ino && now.dev === own.dev && now.ctimeMs === own.ctimeMs;
		} catch {
			return false;
		}
	};
	let finished = () => {};

	const server = net.createServer((connection) => {
		let text = "";
		connection.setEncoding("utf8");
		connection.on("error", () => {});
		connection.on("data", (chunk: string) => {
			text += chunk;
			if (!text.includes("\n")) return;
			void respond(text, connection);
		});
	});

	const stop = () => {
		if (idle !== undefined) clearTimeout(idle);
		clearInterval(watch);
		if (ownsSocket()) {
			server.close();
		} else {
			server.unref();
			finished();
		}
	};
	for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"] as const) process.once(signal, () => process.exit(0));
	process.once("exit", () => {
		if (process.platform !== "win32" && own !== undefined && ownsSocket()) fs.rmSync(where, { force: true });
	});
	const arm = () => {
		if (idle !== undefined) clearTimeout(idle);
		idle = setTimeout(stop, idleMs);
	};
	const watch = setInterval(() => {
		if (!busy && !fs.existsSync(root)) stop();
	}, 30_000);
	watch.unref();

	const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
		const done = queue.then(work, work);
		queue = done;
		return done;
	};

	/** Takes its turn again for each group of a check's files, so an edit made meanwhile waits for one group, not for all. */
	async function lint(text: string): Promise<Reply> {
		try {
			const { files, check = false } = JSON.parse(text) as Request;
			const asked = new Set(files);
			const covered = (file: string) => asked.has(file) || files.some((one) => file.startsWith(`${one}/`));
			const lints: Lint[] = [];
			for (const group of check ? groupsOf(root, files) : [files]) {
				const stale = await inTurn(async () => {
					const changed = changedFiles(seen, snapshot(root));
					if (lints.length === 0 && changed.some((file) => !covered(file))) return true;
					lints.push(await linter(group, check));
					const now = snapshot(root);
					// What else changed in a check's folders is still to be linted, except a file that is gone.
					for (const file of [...group, ...changed.filter(covered)]) {
						const at = now.get(file);
						if (at === undefined) seen.delete(file);
						else if (group.includes(file)) seen.set(file, at);
					}
					return false;
				});
				if (stale) return { stale: true };
			}
			return {
				results: lints.flatMap(({ results }) => results),
				fixed: [...new Set(lints.flatMap(({ fixed }) => fixed))],
			};
		} catch (error) {
			return { error: error instanceof Error ? error.message : String(error) };
		}
	}

	async function respond(text: string, connection: net.Socket) {
		busy = true;
		if (idle !== undefined) clearTimeout(idle);
		const hung = setTimeout(() => process.exit(1), ANSWER_MS * 2 + 120_000);
		const answer = await lint(text);
		clearTimeout(hung);
		busy = false;
		if ("stale" in answer) {
			stop();
		} else {
			arm();
		}
		connection.end(`${JSON.stringify(answer)}\n`);
	}

	await new Promise<void>((resolve, reject) => {
		const listen = () => {
			server.once("error", async (error: NodeJS.ErrnoException) => {
				if (error.code !== "EADDRINUSE") return reject(error);
				if (await answers(where)) return resolve();
				if (process.platform !== "win32") fs.rmSync(where, { force: true });
				listen();
			});
			server.listen(where, () => {
				if (process.platform !== "win32") own = fs.statSync(where);
				arm();
				onListening?.();
			});
		};
		listen();
		finished = resolve;
		server.on("close", resolve);
	});
}

export function ask(root: string, files: string[], timeoutMs = ANSWER_MS, check = false): Promise<Reply | undefined> {
	return new Promise((resolve) => {
		let text = "";
		let settled = false;
		const finish = (reply: Reply | undefined) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			connection.destroy();
			resolve(reply);
		};
		const connection = net.connect(socketPath(root));
		const timer = setTimeout(() => finish(undefined), timeoutMs);
		connection.setEncoding("utf8");
		connection.on("connect", () => connection.write(`${JSON.stringify({ files, check } satisfies Request)}\n`));
		connection.on("data", (chunk: string) => {
			text += chunk;
		});
		connection.on("error", () => finish(undefined));
		connection.on("close", () => {
			try {
				finish(JSON.parse(text) as Reply);
			} catch {
				finish(undefined);
			}
		});
	});
}

async function start(root: string): Promise<boolean> {
	const child = spawn(process.execPath, [import.meta.filename, root], {
		cwd: root,
		detached: true,
		stdio: "ignore",
		windowsHide: true,
	});
	let ended = false;
	for (const event of ["error", "exit"]) child.on(event, () => (ended = true));
	child.unref();
	for (;;) {
		const last = ended;
		if (await answers(socketPath(root))) return true;
		if (last) return false;
		await new Promise((wait) => setTimeout(wait, 50));
	}
}

export async function lintViaServer(root: string, files: string[]): Promise<Lint | undefined> {
	let reply = await ask(root, files);
	if (reply === undefined || "stale" in reply) {
		if (!(await start(root))) return undefined;
		reply = await ask(root, files);
	}
	return reply !== undefined && "results" in reply ? reply : undefined;
}

if (import.meta.main) {
	const root = process.argv[2];
	if (root === undefined) process.exit(1);
	process.chdir(root);
	const linter = await createLinter();
	await serve({
		root,
		linter: linter.lint,
		idleMs: Number(process.env.BASEPLATE_ESLINT_IDLE_MS) || IDLE_MS,
		onListening: () => {
			void linter.load(path.join(root, "package.json")).catch(() => {});
		},
	});
	process.exit(0);
}

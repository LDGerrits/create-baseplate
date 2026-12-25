import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { gameModel } from "../lib/game.ts";

/** Which fixes a lint makes: those of an edit, those of the check, or none. */
export type Fixes = "edit" | "check" | "none";

/**
 * Which rules: every one, those that what a file imports can matter to, or those that look further than a file and what
 * it imports.
 */
export type Part = "all" | "imports" | "further";

interface Request {
	files: string[];
	fixes?: Fixes;
	part?: Part;
	/** End, to make room for the server of another game or worktree. */
	leave?: boolean;
}

export interface Linted {
	filePath: string;
	messages: { line: number; ruleId: string | null; message: string; fatal?: boolean }[];
}

/** What ESLint found, and the rules whose fixes it applied. */
export interface Lint {
	results: Linted[];
	fixed: string[];
	/** The files it wrote those fixes to. */
	rewrote: string[];
	/** The files with a rule on that looks further than the file and what it imports. */
	further: string[];
}

export type Reply = Lint | { stale: true } | { error: string };

type Linter = (files: string[], fixes: Fixes, part: Part) => Promise<Lint>;

/** Gives the linter's types the text these files have now. False when only a new linter would see it. */
type Refresh = (files: string[]) => Promise<boolean>;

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

/**
 * Whether what a rule says of a file can come from more than the file, what it imports and its config. The rules of
 * the game's own plugins may read anything.
 */
export const looksFurther = (rule: string) =>
	rule === "import-x/no-unused-modules" ||
	!/^([^/]+|(@typescript-eslint|roblox-ts|react-hooks|react-x|jest|import-x)\/[^/]+)$/.test(rule);

export interface Config {
	rules?: Record<string, unknown[]>;
	plugins?: Record<string, { rules?: Record<string, Rule> } | undefined>;
}

interface Rule {
	create?: (context: object) => unknown;
	meta?: { docs?: { requiresTypeChecking?: boolean } };
}

/** Whether what a rule says of a file comes from that file's own text. */
export function looksInside(rule: string, config: Config): boolean {
	if (/^([^/]+|react-hooks\/[^/]+)$/.test(rule)) return true;
	const [, plugin = "", name = ""] = /^(roblox-ts|jest)\/(.+)$/.exec(rule) ?? [];
	const meta = config.plugins?.[plugin]?.rules?.[name]?.meta;
	return meta !== undefined && meta.docs?.requiresTypeChecking !== true;
}

const skips = (part: Part, rule: string, config: Config) =>
	part === "imports" ? looksInside(rule, config) : part === "further" && !looksFurther(rule);

/**
 * Typescript-eslint takes every file below a folder such as `/home/a.d.smith/` for a declaration file, in which it
 * leaves unused names alone. Its rules get a path from the game's root there.
 */
function hideRoot(root: string, config: Config) {
	if (!/\.d\./.test(root)) return;
	for (const rule of Object.values(config.plugins?.["@typescript-eslint"]?.rules ?? {})) {
		const { create } = rule;
		if (create === undefined || hidden.has(rule)) continue;
		hidden.add(rule);
		rule.create = (context) => {
			const { filename } = context as { filename: string };
			const from = path.relative(root, filename);
			return create(from.startsWith("..") ? context : Object.create(context, { filename: { value: from } }));
		};
	}
}
const hidden = new WeakSet<Rule>();

/** ESLint in this process: `lint` applies the fixes that an edit, or the check, may make. */
export async function createLinter() {
	const { ESLint } = await import("eslint");
	let making: Fixes = "none";
	let fixed = new Set<string>();
	const options = {
		fix: ({ ruleId }: { ruleId: string | null }) => {
			const apply = making !== "none" && fixable(ruleId, making === "check");
			if (apply && ruleId !== null) fixed.add(ruleId);
			return apply;
		},
		warnIgnored: false,
	};
	const eslint = new ESLint(options);
	const partLinters = new Map<string, typeof eslint>();
	const root = process.cwd();
	const configOf = async (file: string) => {
		const config = (await eslint.calculateConfigForFile(file)) as Config | undefined;
		if (config !== undefined) hideRoot(root, config);
		return config;
	};
	const rulesOf = ({ rules = {} }: Config) => Object.keys(rules).filter((rule) => rules[rule]?.[0] !== 0);
	const lint: Linter = async (files, fixes, part) => {
		making = fixes;
		fixed = new Set();
		const configs = new Map<Config, string[]>();
		for (const file of files) {
			const config = await configOf(file);
			if (config !== undefined) configs.set(config, [...(configs.get(config) ?? []), file]);
		}
		let linter = eslint;
		if (part !== "all") {
			const others = [
				...new Set([...configs.keys()].flatMap((one) => rulesOf(one).filter((rule) => skips(part, rule, one)))),
			].sort();
			linter =
				partLinters.get(others.join()) ??
				new ESLint({
					...options,
					overrideConfig: {
						rules: Object.fromEntries(others.map((rule) => [rule, "off" as const])),
						// A comment that turns off one of the others would seem to do nothing.
						linterOptions: { reportUnusedDisableDirectives: "off" },
					},
				});
			partLinters.set(others.join(), linter);
		}
		const results = files.length === 0 ? [] : await linter.lintFiles(files);
		await ESLint.outputFixes(results);
		return {
			results: results.map(({ filePath, messages }) => ({
				filePath,
				messages: messages.map(({ line, ruleId, message, fatal }) => ({ line, ruleId, message, fatal })),
			})),
			fixed: [...fixed],
			rewrote: results.flatMap(({ filePath, output }) => (output === undefined ? [] : [filePath])),
			further: [...configs].flatMap(([config, of]) => (rulesOf(config).some(looksFurther) ? of : [])),
		};
	};
	// Typescript-eslint keeps the program of its project service and doesn't watch the disk: it learns a file's new
	// text when it parses that file.
	const refresh: Refresh = async (files) => {
		for (const file of files) {
			const config = (await eslint.calculateConfigForFile(file)) as LanguageConfig | undefined;
			const { parser, parserOptions } = config?.languageOptions ?? {};
			if (parser?.parseForESLint === undefined || !parserOptions?.projectService) return false;
			const filePath = path.resolve(file);
			const text = fs.readFileSync(filePath, "utf8");
			try {
				parser.parseForESLint(text, { ...parserOptions, filePath });
			} catch (error) {
				// After a syntax error the program has the text all the same.
				if (error instanceof Error && error.message.includes("project service")) return false;
			}
		}
		return true;
	};
	return {
		lint,
		refresh,
		load: (file: string): Promise<unknown> => eslint.calculateConfigForFile(file),
	};
}

interface LanguageConfig {
	languageOptions?: {
		parser?: { parseForESLint?: (text: string, options: object) => unknown };
		parserOptions?: { projectService?: unknown };
	};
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

const GB = 1024 ** 3;

/** How many servers a machine keeps: each holds up to 0.7 GB, and the one used longest ago makes room for a new one. */
export const serversAtOnce = (memory = os.totalmem()) => Math.max(2, Math.floor(memory / (3 * GB)));

/** A file for each server of this machine, with its socket, and last touched when it last linted. */
const SEATS = path.join(os.homedir(), ".cache", "create-baseplate", "eslint-servers");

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
/** At the root, where the compiler, Rojo and the tasks also write: what a config can be, or can read. */
const isConfig = (name: string) =>
	(SOURCE.test(name) || /^(pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$/.test(name)) &&
	!/^sourcemap\.json$|\.project\.json$/.test(name);
/** Code that ESLint's types can take in again; anything else is part of its config. */
export const isCode = (file: string) => /^(?!\.).+\/.*\.tsx?$/.test(file);
/** What the config takes from the project files, whatever else in them changes. */
const SIDES = "the sides";

const hashOf = (content: string | Buffer) => createHash("sha256").update(content).digest("hex");

/** The files that decide what ESLint says, each with a hash of what is in it: a file written again as it was is no change. */
export function snapshots(root: string): () => Map<string, string> {
	const read = new Map<string, { stamp: string; hash: string }>();
	return () => {
		const seen = new Map<string, string>();
		const note = (file: string) => {
			try {
				const at = path.join(root, file);
				const { mtimeMs, ctimeMs, size } = fs.statSync(at);
				const stamp = `${mtimeMs}:${ctimeMs}:${size}`;
				let known = read.get(file);
				if (known?.stamp !== stamp) {
					known = { stamp, hash: hashOf(fs.readFileSync(at)) };
					read.set(file, known);
				}
				seen.set(file, known.hash);
			} catch {}
		};
		const walk = (folder: string, counts: (name: string) => boolean) => {
			let entries: fs.Dirent[];
			try {
				entries = fs.readdirSync(path.join(root, folder), { withFileTypes: true });
			} catch {
				return;
			}
			for (const entry of entries) {
				const file = folder === "" ? entry.name : `${folder}/${entry.name}`;
				if (entry.isDirectory()) {
					if (!SKIPPED_FOLDERS.has(entry.name) && folder !== "") walk(file, counts);
				} else if (counts(entry.name)) note(file);
			}
		};
		const isSource = (name: string) => SOURCE.test(name);
		const { mounts, roots, starter, stack } = gameModel(root);
		walk("", isConfig);
		for (const folder of new Set(["src", "projects", ...roots])) walk(folder, isSource);
		walk(".baseplate/tooling/lib", (name) => isSource(name) && !name.endsWith(".test.ts"));
		note(".baseplate/project.json");
		note(".baseplate/tooling/hooks/eslint-server.ts");
		const sides = mounts.map(({ instance, path: at, side }) => [instance, at, side]);
		seen.set(SIDES, hashOf(JSON.stringify([sides, roots, starter, stack])));
		return seen;
	};
}

export function changedFiles(before: Map<string, string>, after: Map<string, string>): string[] {
	return [...new Set([...before.keys(), ...after.keys()])].filter((file) => before.get(file) !== after.get(file));
}

const GROUP = 10;
// Taking in this many changes costs about what a new server does.
const MOST_REFRESHED = 30;

/** Every source file in these folders; ESLint leaves out those its config ignores. */
export const sourcesIn = (root: string, folders: string[]): string[] =>
	folders.flatMap((folder) =>
		fs
			.readdirSync(path.join(root, folder), { recursive: true, encoding: "utf8" })
			.filter((file) => SOURCE.test(file) && fs.statSync(path.join(root, folder, file)).isFile())
			.map((file) => `${folder}/${file.split(path.sep).join("/")}`)
			.sort(),
	);

/** The files, and those in the folders, a few at a time. */
function groupsOf(root: string, given: string[]): string[][] {
	const files = given.flatMap((one) =>
		fs.statSync(path.join(root, one), { throwIfNoEntry: false })?.isDirectory() ? sourcesIn(root, [one]) : [one],
	);
	return Array.from({ length: Math.ceil(files.length / GROUP) }, (_, at) => files.slice(at * GROUP, (at + 1) * GROUP));
}

export interface ServeOptions {
	root: string;
	linter: Linter;
	refresh?: Refresh;
	idleMs?: number;
	onListening?: () => void;
	/** Where the machine's servers are listed, and how many there may be. */
	seats?: string;
	most?: number;
}

export async function serve({
	root,
	linter,
	refresh = async () => false,
	idleMs = IDLE_MS,
	onListening,
	seats = SEATS,
	most = serversAtOnce(),
}: ServeOptions): Promise<void> {
	const where = socketPath(root);
	const snapshot = snapshots(root);
	const seen = snapshot();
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
	const seat = path.join(seats, path.basename(where));
	const sit = () => {
		try {
			fs.mkdirSync(seats, { recursive: true });
			fs.writeFileSync(seat, where);
		} catch {}
	};
	process.once("exit", () => {
		if (ownsSocket()) fs.rmSync(seat, { force: true });
	});
	const arm = () => {
		sit();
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

	/** Takes in what changed besides `asked`, which ESLint reads next. Undefined when only a new server can. */
	async function takeIn(asked: string[], covered: (file: string) => boolean): Promise<Map<string, string> | undefined> {
		const now = snapshot();
		const changed = changedFiles(seen, now);
		if (changed.some((file) => !isCode(file) || !now.has(file) || !(seen.has(file) || covered(file)))) return undefined;
		// One file alone is read as it is linted. Of more, the first one's types may come from the next.
		const others = changed.filter((file) => asked.length > 1 || asked[0] !== file);
		if (others.length > MOST_REFRESHED || (others.length > 0 && !(await refresh(others)))) return undefined;
		for (const file of others) seen.set(file, now.get(file) ?? "");
		return now;
	}

	/** Takes its turn again for each group of a check's files, so an edit made meanwhile waits for one group, not for all. */
	async function lint(text: string): Promise<Reply> {
		try {
			const { files, fixes = "edit", part = "all" } = JSON.parse(text) as Request;
			const asked = new Set(files);
			const covered = (file: string) => asked.has(file) || files.some((one) => file.startsWith(`${one}/`));
			const lints: Lint[] = [];
			for (const group of fixes === "edit" ? [files] : groupsOf(root, files)) {
				const stale = await inTurn(async () => {
					const before = (await takeIn(group, covered)) ?? (lints.length > 0 ? snapshot() : undefined);
					if (before === undefined) return true;
					const linted = await linter(group, fixes, part);
					lints.push(linted);
					const rewrote = new Set(linted.rewrote.map((file) => path.relative(root, file).split(path.sep).join("/")));
					const now = snapshot();
					// A file someone else wrote meanwhile keeps the hash of what was linted, so it is taken in next time.
					for (const file of group) {
						const linted = (rewrote.has(file) ? now : before).get(file);
						if (linted !== undefined) seen.set(file, linted);
					}
					return false;
				});
				if (stale) return { stale: true };
			}
			return {
				results: lints.flatMap(({ results }) => results),
				fixed: [...new Set(lints.flatMap(({ fixed }) => fixed))],
				rewrote: lints.flatMap(({ rewrote }) => rewrote),
				further: lints.flatMap(({ further }) => further),
			};
		} catch (error) {
			return { error: error instanceof Error ? error.message : String(error) };
		}
	}

	async function respond(text: string, connection: net.Socket) {
		if (/^\{"leave":true\}/.test(text)) {
			connection.end(`${JSON.stringify({ stale: true } satisfies Reply)}\n`);
			return stop();
		}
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
				void makeRoom(seats, path.basename(where), most);
				onListening?.();
			});
		};
		listen();
		finished = resolve;
		server.on("close", resolve);
	});
}

/** Asks the servers used longest ago to end, until this one fits; what one is linting it still answers. */
async function makeRoom(seats: string, own: string, most: number) {
	const others: { file: string; where: string; used: number }[] = [];
	try {
		for (const name of fs.readdirSync(seats)) {
			if (name === own) continue;
			const file = path.join(seats, name);
			const where = fs.readFileSync(file, "utf8");
			if (await answers(where)) others.push({ file, where, used: fs.statSync(file).mtimeMs });
			else fs.rmSync(file, { force: true });
		}
	} catch {}
	others.sort((a, b) => a.used - b.used);
	for (const { where } of others.slice(0, Math.max(0, others.length + 1 - most)))
		await send(where, { leave: true }, 5000);
}

export const ask = (
	root: string,
	files: string[],
	timeoutMs = ANSWER_MS,
	how: Omit<Request, "files" | "leave"> = {},
): Promise<Reply | undefined> => send(socketPath(root), { files, ...how }, timeoutMs);

function send(where: string, request: Partial<Request>, timeoutMs: number): Promise<Reply | undefined> {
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
		const connection = net.connect(where);
		const timer = setTimeout(() => finish(undefined), timeoutMs);
		connection.setEncoding("utf8");
		connection.on("connect", () => connection.write(`${JSON.stringify(request)}\n`));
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
		refresh: linter.refresh,
		idleMs: Number(process.env.BASEPLATE_ESLINT_IDLE_MS) || IDLE_MS,
		onListening: () => {
			void linter.load(path.join(root, "package.json")).catch(() => {});
		},
	});
	process.exit(0);
}

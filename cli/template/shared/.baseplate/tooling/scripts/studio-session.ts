// A session belongs to whoever started it. `mise run studio` records the session it started in
// .forge/studio-session.json (without its id until Studio is open, so a run stopped halfway still owns
// what it started), and `studio:stop` ends only that one, and only while no `mise run dev` terminal has
// joined it (forge marks the parts such a terminal holds as owned by "start").
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import crossSpawn from "cross-spawn";
import { gameRoot } from "../lib/game.ts";
import { announceUpdate } from "../lib/updates.ts";
import { realHost as machine, studioLauncher } from "./studio-mcp.ts";

const RECORD = ".forge/studio-session.json";
const LOG = ".forge/logs/supervisor.log";
const ROJO_LOG = ".forge/logs/rojo.log";
/** forge's exit code when what a killed session left can't be verified as gone yet. */
const CLEANUP = 6;
/** forge's exit code when no session is running. */
const NONE = 3;
/** forge's exit code when the Rojo plugin in Studio can't talk to the game's Rojo. */
const OTHER_PLUGIN = 7;

interface Part {
	owner?: string | null;
	status?: string;
	place?: string;
	origin?: string;
}
interface Session {
	sessionId?: string;
	started?: boolean;
	services?: { studio?: Part; rojo?: Part; compiler?: Part; syncback?: Part & { lastRun?: Run } };
}
/** One syncback: when it ended, and how long it took. */
interface Run {
	at: string;
	durationMs: number;
	ok: boolean;
}
export interface Result<Data = Session> {
	status: number;
	ok: boolean;
	data?: Data;
	error?: {
		code?: string;
		message?: string;
		hint?: string;
		details?: { hooks?: { ok?: boolean; outputTail?: string[] }[]; outputTail?: string[]; message?: string };
	};
}
interface Owned {
	sessionId?: string;
}

export interface Host {
	forge: <Data = Session>(args: string[]) => Result<Data>;
	attach: (args: string[]) => Promise<number>;
	read: () => Owned | undefined;
	write: (record: Owned | undefined) => void;
	sleep: (ms: number) => Promise<void>;
	/**
	 * The ids of the Studios the Studio MCP lists with this place file, once one is listed ([] if none
	 * in time), and the other Studios it lists: the user's own places.
	 */
	findStudio: (file: string) => Promise<{ ids: string[]; others: Studio[] } | undefined>;
	/** What the sessions here have warned of, oldest first. */
	warnings: () => string[];
	hasWorld: boolean;
	log: (line: string) => void;
}

/** forge's final JSON result, from the last line that holds one; `fallback` says why there is none. */
export function parseResult<Data = Session>(stdout: string, status: number, fallback?: string): Result<Data> {
	const line = stdout
		.split("\n")
		.findLast((text) => text.includes('"type":"result"'))
		?.trim();
	if (line === undefined) {
		return { status, ok: false, error: { message: stdout.trim() || fallback || `forge exited ${status}` } };
	}
	return { ...(JSON.parse(line) as Omit<Result<Data>, "status">), status };
}

/** The warnings in forge's log. `forge up` itself leaves out those from while Studio opens. */
export function warningsIn(log: string): string[] {
	const lines = log.split("\n").filter((line) => line.includes('"type":"warning"') && line.endsWith('"type":"event"}'));
	return lines.map((line) => (JSON.parse(line) as { event: { message: string } }).event.message);
}

const ROJO_CRASHED =
	"Rojo crashed, as it does when a folder it serves is deleted: your code no longer reaches Studio. Press Ctrl+C and run `mise run dev` again; Studio can stay open.";

/** Calls `tell` when Rojo writes to forge's log of it that it crashed, until the function it returns is called. */
export function onRojoCrash(log: string, tell: () => void, interval = 1000): () => void {
	const crashes = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").split("Rojo crashed!").length - 1 : 0);
	let known = crashes();
	// fs.watchFile would miss a crash written before its own first look at the file.
	const watch = setInterval(() => {
		const found = crashes();
		if (found > known) tell();
		known = found;
	}, interval);
	return () => clearInterval(watch);
}

/** While Studio's lock file is there, how long to go without asking forge: a Studio that crashed leaves it. */
const LOCKED_MS = 30_000;

/**
 * Calls `tell` when the session's Studio has closed and its last save is in world/, until the function it returns is
 * called. forge itself leaves that to the terminal that started the session: it stops nothing of its own.
 */
export function onStudioClose(host: Pick<Host, "forge" | "sleep">, tell: () => void, interval = 2000): () => void {
	let place: string | undefined;
	let asked = 0;
	let asking = false;
	let ended = false;
	const closed = () => {
		asked = Date.now();
		const studio = host.forge(["status"]).data?.services?.studio;
		if (studio?.status === "opening" || studio?.status === "open") place = studio.place;
		return place !== undefined && studio?.status === "closed";
	};
	const look = async () => {
		if (place !== undefined && fs.existsSync(`${place}.lock`) && Date.now() - asked < LOCKED_MS) return;
		if (!closed()) return;
		await syncedBySession(host, fs.statSync(place ?? "", { throwIfNoEntry: false })?.mtime.toISOString());
		if (ended || !closed()) return;
		clearInterval(watch);
		tell();
	};
	const watch = setInterval(() => {
		if (asking) return;
		asking = true;
		look().finally(() => {
			asking = false;
		});
	}, interval);
	return () => {
		ended = true;
		clearInterval(watch);
	};
}

/** Ends `forge start` as Ctrl+C does. On Windows a signal reaches only the shell it runs in. */
function interrupt(child: ChildProcess) {
	if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
	else child.kill("SIGINT");
}

const STUDIO_CLOSED = "Studio closed, so this session ends. `mise run dev` opens it again.";

export function forge<Data = Session>(args: string[]): Result<Data> {
	const run = crossSpawn.sync("forge", [...args, "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
	return parseResult<Data>(run.stdout ?? "", run.status ?? 1, run.stderr?.trim() || run.error?.message);
}

const hasWorld = fs.existsSync("world/default.project.json");

const realHost = (): Host => ({
	forge,
	attach: (args) => {
		const unwatch = [onRojoCrash(ROJO_LOG, () => console.log(ROJO_CRASHED))];
		return new Promise<number>((resolve, reject) => {
			const child = crossSpawn("forge", args, { stdio: "inherit" });
			let closed = false;
			// Without a world/, the map is in the user's own place, which Rojo serves too.
			if (hasWorld) {
				const end = () => {
					closed = true;
					console.log(STUDIO_CLOSED);
					interrupt(child);
				};
				unwatch.push(onStudioClose({ forge, sleep }, end));
			}
			for (const signal of ["SIGTERM", "SIGHUP"] as const) process.once(signal, () => child.kill(signal));
			child.once("error", reject);
			child.once("exit", (status) => resolve(closed ? 0 : (status ?? 1)));
		}).finally(() => {
			for (const end of unwatch) end();
		});
	},
	read: () => {
		try {
			return JSON.parse(fs.readFileSync(RECORD, "utf8")) as Owned;
		} catch {
			return undefined;
		}
	},
	write: (record) => {
		if (record === undefined) fs.rmSync(RECORD, { force: true });
		else {
			fs.mkdirSync(path.dirname(RECORD), { recursive: true });
			fs.writeFileSync(RECORD, `${JSON.stringify(record)}\n`);
		}
	},
	sleep,
	findStudio,
	warnings: () => (fs.existsSync(LOG) ? warningsIn(fs.readFileSync(LOG, "utf8")) : []),
	hasWorld,
	log: (line) => console.log(line),
});

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const ATTACH_MS = 30_000;

function findStudio(file: string): Promise<{ ids: string[]; others: Studio[] } | undefined> {
	const launcher = studioLauncher(machine);
	if (launcher === undefined) return Promise.resolve(undefined);
	return new Promise((resolve) => {
		const server = spawn(launcher.command, launcher.args, { stdio: ["pipe", "pipe", "ignore"] });
		let pending = "";
		let asked = 0;
		let others: Studio[] = [];
		const finish = (ids: string[] | undefined) => {
			clearTimeout(timer);
			server.kill();
			resolve(ids === undefined ? undefined : { ids, others });
		};
		const timer = setTimeout(() => finish(asked > 0 ? [] : undefined), ATTACH_MS);
		const send = (message: object) => server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
		const ask = () =>
			send({ id: ++asked + 1, method: "tools/call", params: { name: "list_roblox_studios", arguments: {} } });
		server.on("error", () => finish(undefined));
		server.stdin.on("error", () => finish(undefined));
		server.stdout.on("data", (chunk: Buffer) => {
			pending += chunk.toString();
			for (let end = pending.indexOf("\n"); end >= 0; end = pending.indexOf("\n")) {
				const line = pending.slice(0, end);
				pending = pending.slice(end + 1);
				let message: { id?: number; result?: { content?: { text?: string }[] } };
				try {
					message = JSON.parse(line);
				} catch {
					continue;
				}
				if (message.id === 1) {
					send({ method: "notifications/initialized" });
					ask();
				} else if (message.id !== undefined) {
					const listed = studiosIn(message.result?.content?.[0]?.text, file);
					others = listed.others;
					const { ids } = listed;
					if (ids.length > 0) finish(ids);
					else setTimeout(ask, 2000);
				}
			}
		});
		send({
			id: 1,
			method: "initialize",
			params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "studio-session", version: "1" } },
		});
	});
}

export interface Studio {
	id: string;
	name?: string;
	file?: string;
}

/** The Studios in a `list_roblox_studios` answer: the ids of those with `file` open, and the others, the user's own. */
export function studiosIn(answer: string | undefined, file: string): { ids: string[]; others: Studio[] } {
	let studios: Partial<Studio>[] = [];
	try {
		studios = (JSON.parse(answer ?? "") as { studios?: Partial<Studio>[] }).studios ?? [];
	} catch {}
	const listed = studios.filter((studio): studio is Studio => typeof studio.id === "string");
	return {
		ids: listed.filter((studio) => studio.file === file).map((studio) => studio.id),
		others: listed.filter((studio) => studio.file !== file),
	};
}

const heldByTerminal = (session: Session | undefined) =>
	Object.values(session?.services ?? {}).some((part) => part?.owner === "start");

const CLEARING = "Clearing what an earlier session left behind (forge checks each process is that session's own).";

function withCleanup(host: Host, args: string[]): Result {
	const known = host.warnings().length;
	let result = host.forge(args);
	if (result.status === CLEANUP) {
		host.log(CLEARING);
		result = host.forge([...args, "--force"]);
	}
	for (const warning of new Set(host.warnings().slice(known))) host.log(warning);
	return result;
}

const PLUGIN_FIX =
	"The Rojo plugin in Studio is from another version of Rojo: `mise run doctor` says how to replace it. Every project uses that plugin, so an agent asks the user first.";

const REFERENCE =
	"An attribute there holds a reference to an instance, which can't be saved: use an ObjectValue instead.";

function failure(result: Result<unknown>): string {
	const error = result.error ?? {};
	const cause = error.details?.message;
	const hint =
		result.status === OTHER_PLUGIN
			? PLUGIN_FIX
			: cause?.includes("Attributes cannot be decoded")
				? REFERENCE
				: error.hint;
	return [error.message ?? `forge exited ${result.status}`, cause, hint].filter(Boolean).join("\n");
}

const isOwn = (record: Owned | undefined, session: Session | undefined) =>
	record !== undefined &&
	(record.sessionId === undefined ? !heldByTerminal(session) : record.sessionId === session?.sessionId);

/** Ends the session that opening Studio started before it failed. */
function endLeftover(host: Host, before: string | undefined): void {
	const session = host.forge(["status"]).data;
	if (session?.sessionId !== undefined && session.sessionId !== before && !heldByTerminal(session)) {
		const down = withCleanup(host, ["down"]);
		if (!down.ok) {
			host.log(`Couldn't stop the session this started: ${failure(down)}`);
			return;
		}
	}
	if (before === undefined) host.write(undefined);
}

async function announce(host: Host, file: string): Promise<number> {
	const found = await host.findStudio(file);
	const ids = found?.ids;
	if (ids === undefined) {
		host.log(
			`In the Studio MCP, drive only the Studio whose \`file\` is "${file}": call \`list_roblox_studios\` until it is listed (about half a minute after Studio opens) and use its \`id\`. Every other Studio is the user's or another checkout's.`,
		);
	} else if (ids.length === 0) {
		host.log(
			`Studio's MCP didn't list ${file} within half a minute. Check that Studio's MCP server is on (Assistant → … → Manage MCP Servers → Enable Studio as MCP server), then run \`mise run studio\` again.`,
		);
		return 1;
	} else {
		host.log(
			`In the Studio MCP, pass studio_id "${ids[0]}" in every call: it is the Studio with ${file}. Leave every other Studio alone; it's the user's or another checkout's.`,
		);
		if (ids.length > 1) host.log(`(${ids.length} Studios have ${file} open; the others: ${ids.slice(1).join(", ")}.)`);
	}
	if (!host.hasWorld) host.log(mapNote(found?.others));
	return 0;
}

function mapNote(others: Studio[] | undefined): string {
	const named = (studio: Studio) => `${studio.name ?? studio.file ?? "a place"} (studio_id "${studio.id}")`;
	if (others === undefined || others.length === 0) {
		return "This place holds the code but no map: Studio keeps the map in the user's own place. To look at or change it, ask the user to open their place in Studio (with `mise run dev` running), then use that Studio.";
	}
	return `This place holds the code but no map: Studio keeps the map in the user's own place. Open now: ${others.map(named).join(", ")}. To look at or change the map, ask the user which is the game's place, then use that Studio (the edit-world skill).`;
}

export async function open(host: Host, show = false): Promise<number> {
	const before = host.forge(["status"]).data?.sessionId;
	if (before === undefined) host.write({});
	host.log("Opening Studio: usually within half a minute, at most three.");
	const result = withCleanup(host, ["up", "--studio", ...(host.hasWorld ? ["--syncback"] : [])]);
	const session = result.data;
	if (!result.ok || session === undefined) {
		host.log(`Couldn't open Studio: ${failure(result)}`);
		endLeftover(host, before);
		return 1;
	}
	const studio = session.services?.studio ?? {};
	const file = path.basename(studio.place ?? "");
	const mine = session.started === true || isOwn(host.read(), session);
	host.write(mine ? { sessionId: session.sessionId } : undefined);
	host.log(
		mine
			? `Studio is open on ${file}, in a session you started: end it with \`mise run studio:stop\`.`
			: `Studio is open on ${file}, in a session someone else started: use it, and leave it running (\`mise run studio:stop\` won't end it).`,
	);
	if (studio.origin === "found") {
		host.log(
			"That Studio was already open before the session: it is the user's. Ask before saving in it or closing it.",
		);
	}
	const shown = show ? host.forge(["show"]) : undefined;
	if (shown?.ok === false) host.log(`Couldn't bring Studio into view: ${failure(shown)}`);
	if ((await announce(host, file)) !== 0) return 1;
	if (host.hasWorld) host.log("Write Studio's edits into world/ with `mise run save`.");
	return shown?.ok === false ? 1 : 0;
}

/** `mise run studio:stop`: ends the session only when `mise run studio` started it and no terminal holds it. */
export function stop(host: Host): number {
	const status = host.forge(["status"]);
	const recorded = host.read();
	if (status.status === NONE || !status.ok) {
		host.write(undefined);
		host.log("No forge session is running here.");
		return 0;
	}
	const session = status.data;
	if (!isOwn(recorded, session)) {
		host.log(
			"This session wasn't started by `mise run studio` here (a `mise run dev` terminal or someone else did): left running.",
		);
		return 0;
	}
	if (heldByTerminal(session)) {
		host.write(undefined);
		host.log("A `mise run dev` terminal has joined this session: left running for it. It ends with Ctrl+C there.");
		return 0;
	}
	const down = withCleanup(host, ["down"]);
	if (!down.ok) {
		host.log(`Couldn't stop the session: ${failure(down)}`);
		return 1;
	}
	host.write(undefined);
	host.log("Stopped the session and closed its Studio, without saving.");
	return 0;
}

/** `mise run studio:restart`: rebuilds Studio's place from world/, unless a terminal holds Studio. */
export async function restart(host: Host): Promise<number> {
	const status = host.forge(["status"]);
	if (status.status === NONE || !status.ok) {
		host.log("No forge session is running here: `mise run studio` opens one, on a place built from world/.");
		return 0;
	}
	if (status.data?.services?.studio?.owner === "start") {
		host.log(
			"A `mise run dev` terminal holds this Studio, so it restarts there (an agent asks the user): `mise run save`, close Studio, which ends that session, then `mise run dev`.",
		);
		return 1;
	}
	const result = withCleanup(host, ["restart"]);
	if (!result.ok) {
		host.log(`Couldn't restart Studio: ${failure(result)}`);
		return 1;
	}
	host.log("Studio reopened on a place built from world/; its id in the Studio MCP changed.");
	return announce(host, path.basename(status.data?.services?.studio?.place ?? ""));
}

/** How often to look, at half a second or more a look, for the session to notice a save: it looks twice a second. */
const LOOKS = 10;

/**
 * Waits for the syncback the session runs by itself after the save at `mtime`, and says whether it
 * passed. Asking for one as well would leave the session's own rewriting world/ while the caller,
 * and whatever it does next, reads it.
 */
async function syncedBySession(host: Pick<Host, "forge" | "sleep">, mtime: string | undefined): Promise<boolean> {
	if (mtime === undefined) return false;
	for (let looks = 0; looks < LOOKS; ) {
		const { status, lastRun } = host.forge(["status"]).data?.services?.syncback ?? {};
		// Both times are in whole milliseconds.
		if (lastRun !== undefined && Date.parse(lastRun.at) - lastRun.durationMs + 5 >= Date.parse(mtime))
			return lastRun.ok;
		if (status !== "running") looks++;
		await host.sleep(100);
	}
	return false;
}

/** `forge save`'s result, with what a plugin in Studio can't read, such as the collision groups. */
interface Saved {
	mtime?: string;
	warnings?: { service: string; property: string }[];
}

/**
 * `mise run save`: saves Studio's place and syncs it into world/, printing only what went wrong, in
 * the words of the step that stopped it, rather than forge's JSON (whose hint to remove a failing
 * hook is wrong here: the hooks are what keep the sync from losing work).
 */
export async function sync(host: Host): Promise<number> {
	if (!host.forge(["status"]).ok) {
		host.log(
			"No forge session is running here, so there's no Studio to sync from: `mise run studio` opens one (agents), `mise run dev` (people).",
		);
		return 1;
	}
	const saved = host.forge<Saved>(["save"]);
	if (!saved.ok) {
		host.log(
			`Couldn't save Studio's place: ${failure(saved)}\nWhat Studio saves itself (Ctrl+S, or \`save_place\` in the Studio MCP) also reaches world/.`,
		);
		return 1;
	}
	for (const { service, property } of saved.data?.warnings ?? []) {
		host.log(
			`This save can't read ${service}.${property}. If it changed, save in Studio itself too (Ctrl+S, or \`save_place\` in the Studio MCP): the session writes that save into world/ whole.`,
		);
	}
	if (await syncedBySession(host, saved.data?.mtime)) return 0;
	// Its result holds what the hooks and Rojo said, which a run of the session's own doesn't keep.
	const synced = host.forge(["sync"]);
	if (synced.ok) return 0;
	const hooks = synced.error?.details?.hooks?.filter((hook) => hook.ok === false) ?? [];
	const said = hooks.flatMap((hook) => hook.outputTail ?? []);
	const rojo = synced.error?.details?.outputTail ?? [];
	host.log(said.length > 0 ? said.join("\n") : rojo.length > 0 ? rojo.join("\n") : failure(synced));
	return 1;
}

export async function dev(host: Host): Promise<number> {
	const status = host.forge(["status"]);
	if (status.ok && heldByTerminal(status.data)) {
		host.log(
			"`mise run dev` is already running for this checkout in another terminal: use that one, or press Ctrl+C there first.",
		);
		return 1;
	}
	let code = await host.attach(["start", "--syncback"]);
	if (code === CLEANUP) {
		host.log(CLEARING);
		code = await host.attach(["start", "--syncback", "--force"]);
	}
	if (code === OTHER_PLUGIN) host.log(PLUGIN_FIX);
	return code;
}

if (import.meta.main) {
	const show = process.argv.includes("--show");
	const commands = { open: (host: Host) => open(host, show), stop, restart, dev, sync };
	const name = process.argv[2] as keyof typeof commands;
	if (!(name in commands)) {
		console.error(`usage: node .baseplate/tooling/scripts/studio-session.ts ${Object.keys(commands).join("|")}`);
		process.exit(2);
	}
	if (name === "dev") await announceUpdate(gameRoot());
	process.exitCode = await commands[name](realHost());
}

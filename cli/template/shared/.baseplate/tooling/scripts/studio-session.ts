// A session belongs to whoever started it. `mise run studio` records the session it started in
// .forge/studio-session.json, and `studio:stop` ends only that one, and only while no `mise run dev`
// terminal has joined it (forge marks the parts such a terminal holds as owned by "start").
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import crossSpawn from "cross-spawn";
import { gameRoot } from "../lib/game.ts";
import { announceUpdate } from "../lib/updates.ts";
import { realHost as machine, studioLauncher } from "./studio-mcp.ts";

const RECORD = ".forge/studio-session.json";
/** forge's exit code when what a killed session left can't be verified as gone yet. */
const CLEANUP = 6;
/** forge's error when Studio didn't report back in time, whether or not it opened. */
const NOT_CONNECTED = "studio_launch_failed";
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
	services?: { studio?: Part; rojo?: Part; compiler?: Part };
}
export interface Result<Data = Session> {
	status: number;
	ok: boolean;
	data?: Data;
	error?: {
		code?: string;
		message?: string;
		hint?: string;
		details?: { hooks?: { ok?: boolean; outputTail?: string[] }[]; outputTail?: string[] };
	};
}

export interface Host {
	forge: (args: string[]) => Result;
	attach: (args: string[]) => number;
	read: () => { sessionId: string } | undefined;
	write: (record: { sessionId: string } | undefined) => void;
	/**
	 * The ids of the Studios the Studio MCP lists with this place file, once one is listed ([] if none
	 * in time), and the other Studios it lists: the user's own places.
	 */
	findStudio: (file: string) => Promise<{ ids: string[]; others: Studio[] } | undefined>;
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
	const result = JSON.parse(line) as Omit<Result<Data>, "status">;
	return { ...result, status };
}

export function forge<Data = Session>(args: string[]): Result<Data> {
	const run = crossSpawn.sync("forge", [...args, "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
	return parseResult<Data>(run.stdout ?? "", run.status ?? 1, run.stderr?.trim() || run.error?.message);
}

const realHost = (): Host => ({
	forge,
	attach: (args) => crossSpawn.sync("forge", args, { stdio: "inherit" }).status ?? 1,
	read: () => {
		try {
			return JSON.parse(fs.readFileSync(RECORD, "utf8")) as { sessionId: string };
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
	findStudio,
	hasWorld: fs.existsSync("world/default.project.json"),
	log: (line) => console.log(line),
});

const ATTACH_MS = 120_000;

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

function retried<T>(host: Host, args: string[], run: (args: string[]) => T, status: (result: T) => number): T {
	const first = run(args);
	if (status(first) !== CLEANUP) return first;
	host.log("Clearing what an earlier session left behind (forge checks each process is that session's own).");
	return run([...args, "--force"]);
}

const withCleanup = (host: Host, args: string[]): Result => retried(host, args, host.forge, (result) => result.status);

const PLUGIN_FIX =
	"The Rojo plugin in Studio is from another version of Rojo: `mise run doctor` says how to replace it. Every project uses that plugin, so an agent asks the user first.";

function failure(result: Result): string {
	const error = result.error ?? {};
	if (result.status === OTHER_PLUGIN) return [error.message, PLUGIN_FIX].filter(Boolean).join("\n");
	return [error.message ?? `forge exited ${result.status}`, error.hint].filter(Boolean).join("\n");
}

const OWN_SAVE = "Save in Studio itself (Ctrl+S, or `save_place` in the Studio MCP), then run `mise run save`.";

/**
 * The session `forge up` left running when Studio opened but never connected to it. Studio 0.751 and later refuse a
 * plugin's requests to 127.0.0.1, where rbx-forge 2.4.1 has its plugins look for the session.
 */
function unconnected(host: Host, result: Result): Session | undefined {
	if (result.error?.code !== NOT_CONNECTED || !host.hasWorld) return undefined;
	const session = host.forge(["status"]).data;
	return session?.services?.studio?.status === "opening" ? session : undefined;
}

/** Ends the session that opening Studio started before it failed: `stop` wouldn't know it as its own. */
function endLeftover(host: Host, before: string | undefined): void {
	const session = host.forge(["status"]).data;
	if (session?.sessionId === undefined || session.sessionId === before || heldByTerminal(session)) return;
	const down = withCleanup(host, ["down"]);
	if (!down.ok) host.log(`Couldn't stop the session this started: ${failure(down)}`);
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
			`Studio's MCP didn't list ${file} within two minutes. Check that Studio's MCP server is on (Assistant → … → Manage MCP Servers → Enable Studio as MCP server), then run \`mise run studio\` again.`,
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

export async function open(host: Host): Promise<number> {
	const before = host.forge(["status"]).data?.sessionId;
	const result = withCleanup(host, ["up", "--studio", ...(host.hasWorld ? ["--syncback"] : [])]);
	const alone = unconnected(host, result);
	const session = result.ok ? result.data : alone;
	if (session === undefined) {
		host.log(`Couldn't open Studio: ${failure(result)}`);
		endLeftover(host, before);
		return 1;
	}
	const studio = session.services?.studio ?? {};
	const file = path.basename(studio.place ?? "");
	const recorded = host.read();
	const started = session.started === true || (alone !== undefined && !heldByTerminal(alone));
	const mine = started || recorded?.sessionId === session.sessionId;
	if (started && session.sessionId !== undefined) host.write({ sessionId: session.sessionId });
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
	if ((await announce(host, file)) !== 0) return 1;
	if (alone !== undefined) {
		host.log(
			`Studio opened but didn't connect to the session, so it has the world without the game's code, and \`mise run save\` can't make it save. ${OWN_SAVE} To try the code, use \`mise run play\`. Studio 0.751 and later refuse the address rbx-forge 2.4.1 uses (127.0.0.1); a newer rbx-forge may have fixed it.`,
		);
	} else if (host.hasWorld) host.log("Write Studio's edits into world/ with `mise run save`.");
	return 0;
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
	if (recorded?.sessionId !== session?.sessionId) {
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
			"A `mise run dev` terminal holds this Studio, so it restarts there: Ctrl+C in that terminal, then `mise run dev` (an agent asks the user). Sync first, since a restart drops what Studio hasn't saved.",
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

/**
 * `mise run save`: saves Studio's place and syncs it into world/, printing only what went wrong, in
 * the words of the step that stopped it, rather than forge's JSON (whose hint to remove a failing
 * hook is wrong here: the hooks are what keep the sync from losing work).
 */
export function sync(host: Host): number {
	const status = host.forge(["status"]);
	if (!status.ok) {
		host.log(
			"No forge session is running here, so there's no Studio to sync from: `mise run studio` opens one (agents), `mise run dev` (people).",
		);
		return 1;
	}
	const alone = status.data?.services?.studio?.status === "opening";
	if (alone) {
		host.log(
			"Studio isn't connected to the session, so this takes what Studio itself last saved. Changed something since? Save in Studio (Ctrl+S, or `save_place` in the Studio MCP) and run this again.",
		);
	} else {
		const saved = host.forge(["save"]);
		if (!saved.ok) {
			host.log(`Couldn't save Studio's place: ${failure(saved)}\n${OWN_SAVE}`);
			return 1;
		}
	}
	const synced = host.forge([alone ? "syncback" : "sync"]);
	if (synced.ok) return 0;
	const hooks = synced.error?.details?.hooks?.filter((hook) => hook.ok === false) ?? [];
	const said = hooks.flatMap((hook) => hook.outputTail ?? []);
	const rojo = synced.error?.details?.outputTail ?? [];
	host.log(said.length > 0 ? said.join("\n") : rojo.length > 0 ? rojo.join("\n") : failure(synced));
	return 1;
}

export function dev(host: Host): number {
	const status = host.forge(["status"]);
	if (status.ok && heldByTerminal(status.data)) {
		host.log(
			"`mise run dev` is already running for this checkout in another terminal: use that one, or press Ctrl+C there first.",
		);
		return 1;
	}
	const code = retried(host, ["start", "--syncback"], host.attach, (exit) => exit);
	if (code === OTHER_PLUGIN) host.log(PLUGIN_FIX);
	return code;
}

if (import.meta.main) {
	const commands = { open, stop, restart, dev, sync };
	const name = process.argv[2] as keyof typeof commands;
	if (!(name in commands)) {
		console.error(`usage: node .baseplate/tooling/scripts/studio-session.ts ${Object.keys(commands).join("|")}`);
		process.exit(2);
	}
	if (name === "dev") await announceUpdate(gameRoot());
	process.exitCode = await commands[name](realHost());
}

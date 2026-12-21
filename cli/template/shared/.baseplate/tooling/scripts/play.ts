// `mise run play`: plays the game offline in r-interface, the server and one player's client, with the world
// and the UI drawn, does what it is told, saves pictures and reports every script error. With
// --window it opens a window to play it by hand, and --flag goes back to a moment flagged there.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { PROFILESTORE_NOISE } from "../lib/engine.ts";
import { FLAGS, flagFor, flagsIn, noteOf, savedOnWindows, takeFlag } from "../lib/flags.ts";
import { gameProjectOf, gameRoot } from "../lib/game.ts";
import { type LeftOut, leftOutIn, leftOutReport } from "../lib/left-out.ts";
import { ACTIONS, type Action, findGui, isKey, parseAction, touchPart, writtenOut } from "../lib/play-actions.ts";
import { foldPackageFrames, gameTrace, scriptsOf, sourceNamer } from "../lib/trace.ts";
import { isWsl, type WindowsRInterface, windowsRInterface } from "./windows-r-interface.ts";

const HELP = `mise run play                      start the game, wait 3 s, save a picture, report errors
mise run play <action>...       do these in order, then save a last picture (build/play/end.png)
mise run play --window          open a window and play it yourself; F8 flags a moment, with a note
mise run play --flag            go back to the last flagged moment: what was on screen, the note,
                                   and the game as it was, to look into with actions (--flag <name>
                                   for an older one)

Actions, each one argument:
${ACTIONS}

  mise run play "wait 1" "key W 2" "click Buy" "server return #game.Players:GetPlayers()"

Takes --viewport <width>x<height> (960x540 by default). Without Roblox Studio installed there is no
text in the pictures and the character can't walk, as Studio supplies both.`;

// What r-interface says once when it finds no Studio; it names only the player scripts that come from there.
const NO_STUDIO = /^(\w+: )?Roblox's default player scripts/;
const noStudio = () => console.log("! no Roblox Studio found: the pictures have no text, and the character can't walk");

let args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
	console.log(HELP);
	process.exit(0);
}
const flag = args.indexOf("--viewport");
const viewport = flag === -1 ? "960x540" : (args[flag + 1] ?? "");
if (flag !== -1) args = args.filter((_, i) => i !== flag && i !== flag + 1);
const window = args.includes("--window");
const flagged = takeFlag(args.filter((arg) => arg !== "--window"));
const parsed = flagged.rest.map(parseAction);
const problem = parsed.find((action) => typeof action === "string");
if (problem !== undefined) {
	console.error(`✗ ${problem}`);
	process.exit(2);
}
const actions = parsed as Action[];
if (actions.length === 0 && !flagged.asked) actions.push({ do: "wait", seconds: 3 });

const OUT = "build/play";
const shown = (file: string) => path.relative(process.env.ROOT ?? process.cwd(), path.resolve(file));

let moment: string | undefined;
if (flagged.asked) {
	const all = flagsIn(FLAGS);
	const name = flagged.name ?? all.at(-1);
	if (name === undefined || !all.includes(name)) {
		console.error(
			name === undefined
				? "✗ nothing is flagged yet: play with `mise run play --window` and press F8 at the moment you mean"
				: `✗ no flag ${name}. The flags: ${all.join(", ") || "none"}`,
		);
		process.exit(1);
	}
	moment = path.join(FLAGS, name);
}

const project = gameProjectOf(gameRoot(), path.relative(gameRoot(), process.cwd()).replaceAll("\\", "/") || ".");

/** r-interface's Windows build, where WSL can use it; otherwise says what will be worse for it. */
async function onWindows(otherwise: string): Promise<WindowsRInterface | undefined> {
	const found = await windowsRInterface(gameRoot());
	if (typeof found !== "string") return found;
	console.log(`! ${found}, so ${otherwise}`);
	return undefined;
}

if (window) {
	const windows = isWsl() ? await onWindows("the window runs on Linux, where it is slow") : undefined;
	const before = new Set(flagsIn(FLAGS));
	const size = flag === -1 ? [] : ["--viewport", viewport];
	console.log("Playing in a window. F8 flags a moment for your agent: type what's wrong, then Enter.");
	const playing = spawn(windows?.exe ?? "r-interface", ["play", project, "--out", OUT, "--flags", FLAGS, ...size], {
		stdio: ["inherit", "pipe", "pipe"],
		env: windows?.env ?? process.env,
	});
	// The window prints the game's output as "<kind>: <message>".
	const pass = (from: NodeJS.ReadableStream, to: NodeJS.WriteStream) =>
		readline.createInterface({ input: from }).on("line", (line) => {
			if (NO_STUDIO.test(line)) noStudio();
			else if (!PROFILESTORE_NOISE.test(line)) to.write(`${line}\n`);
		});
	pass(playing.stdout, process.stdout);
	pass(playing.stderr, process.stderr);
	const run = await new Promise<{ status: number | null; error?: Error }>((resolve) => {
		playing.on("error", (error) => resolve({ status: null, error }));
		playing.on("close", (status) => resolve({ status }));
	});
	if (run.error)
		console.error(`✗ couldn't start r-interface (${run.error.message}); run it through mise: mise run play`);
	const made = flagsIn(FLAGS).filter((name) => !before.has(name));
	if (made.length > 0) {
		console.log(`\nYou flagged ${made.length === 1 ? "a moment" : `${made.length} moments`}:`);
		for (const name of made) console.log(`  ${name}  ${noteOf(path.join(FLAGS, name))}`);
		console.log('Tell your agent "look at my flag".');
	}
	process.exit(run.status ?? 1);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const withSources = sourceNamer(scriptsOf(project));

interface Eval {
	id?: number;
	status?: string;
	values?: unknown[];
	message?: string;
}

interface Reply extends Eval {
	type?: string;
	error?: string;
	/** The evals that yielded and ended in this step. */
	evals?: Eval[];
	time?: number;
	same?: boolean;
	output?: { lines: { kind: string; message: string; side?: string; trace?: string }[]; skipped?: number };
}

// Everything runs on Linux but the replay of a flag from a Windows window.
const windows =
	moment !== undefined && isWsl() && savedOnWindows(moment)
		? await onWindows("the replay runs on Linux, whose picture differs a little")
		: undefined;
const forInterface = windows?.path ?? ((file: string) => path.resolve(file));
const session =
	moment === undefined
		? [project, "--viewport", viewport]
		: ["--replay", flagFor(moment, forInterface(process.cwd()), path.join(OUT, "flag")), "--session"];
const player = spawn(windows?.exe ?? "r-interface", ["play", ...session, "--headless", "--out", OUT], {
	env: windows?.env ?? process.env,
});
let log = "";
const leftOut: LeftOut[] = [];
const aside = (line: string) => {
	const missing = leftOutIn(line);
	if (missing) leftOut.push(missing);
	log = `${log}${line}\n`.slice(-4000);
};
readline.createInterface({ input: player.stderr }).on("line", aside);
let errors = 0;
let failed = false;
let doing = "starting";
let time = 0;
const waiting: ((reply: Reply) => void)[] = [];
const replies: Reply[] = [];
const stopped = (why: string) => {
	console.log(`✗ the game stopped running: ${why}\n${log.trim()}`);
	process.exit(1);
};
player.on("error", (error) =>
	stopped(`couldn't start r-interface (${error.message}); run it through mise: mise run play`),
);
let quitting = false;
player.on("exit", (code) => {
	if (!quitting) stopped(`r-interface exited with ${code}`);
});
readline.createInterface({ input: player.stdout }).on("line", (line) => {
	if (!line.startsWith("@@R-INTERFACE ")) {
		aside(line);
		return;
	}
	const reply = JSON.parse(line.slice("@@R-INTERFACE ".length)) as Reply;
	const next = waiting.shift();
	if (next) next(reply);
	else replies.push(reply);
});

const endedEvals = new Map<number, Eval>();

function report(reply: Reply) {
	time = reply.time ?? time;
	for (const ended of reply.evals ?? []) if (ended.id !== undefined) endedEvals.set(ended.id, ended);
	const lost = reply.output?.skipped ?? 0;
	if (lost > 0) {
		failed = true;
		console.log(`✗ the game printed too much to show: ${lost} lines are lost, and an error may be among them`);
	}
	for (const { kind, side, message, trace } of reply.output?.lines ?? []) {
		if (NO_STUDIO.test(message)) {
			noStudio();
			continue;
		}
		if (PROFILESTORE_NOISE.test(message)) continue;
		if (kind === "error") errors++;
		const label = kind === "print" || kind === "info" ? "" : `${kind === "missing" ? "not emulated offline" : kind}: `;
		console.log(`  [${side}] ${label}${foldPackageFrames(withSources(message)).replaceAll("\n", "\n    ")}`);
		const frames = gameTrace(trace, withSources);
		if (frames !== undefined) console.log(`    ${frames.replaceAll("\n", "\n    ")}`);
	}
}

const REPLY_LINES = 5000;
// A loop that never yields stops r-interface from ever answering.
let replyMs = 60_000;

async function read(): Promise<Reply> {
	let timer: NodeJS.Timeout | undefined;
	const reply =
		replies.shift() ??
		(await new Promise<Reply>((resolve) => {
			timer = setTimeout(() => {
				quitting = true;
				player.kill("SIGKILL");
				console.log(
					`✗ the game hasn't answered for ${replyMs / 1000} s while ${doing}: a script is probably looping without yielding`,
				);
				process.exit(1);
			}, replyMs);
			waiting.push(resolve);
		}));
	clearTimeout(timer);
	report(reply);
	return reply;
}

function send(command: object): Promise<Reply> {
	player.stdin.write(`${JSON.stringify(command)}\n`);
	return read();
}

// In half seconds, as r-interface keeps only the last few thousand lines a step printed.
async function step(seconds: number, events: object[] = []) {
	let frames = Math.max(1, Math.round(seconds * 60));
	for (let first = true; frames > 0; first = false, frames -= 30) {
		await send({ cmd: "step", frames: Math.min(frames, 30), events: first ? events : [] });
	}
}

async function shoot(name: string) {
	const file = path.join(OUT, `${name}.png`);
	await send({ cmd: "screenshot", file: forInterface(file) });
	console.log(`▣ ${shown(file)}  at ${time.toFixed(1)} s`);
}

async function evaluate(side: "server" | "client", source: string): Promise<unknown[] | undefined> {
	const reply = await send({ cmd: "eval", side, source });
	if (reply.status === "ok") return reply.values ?? [];
	errors++;
	console.log(`✗ ${side}: ${reply.message ?? reply.error ?? JSON.stringify(reply)}`);
	return undefined;
}

const EVAL_SECONDS = 30;

/**
 * Runs `source`, letting the game go on until it's done when it waits. Returns whether it succeeded and what
 * it returned, written out, or raised.
 */
async function finish(side: "server" | "client", source: string): Promise<[boolean, string] | undefined> {
	let result: Eval | undefined = await send({ cmd: "eval", side, source: writtenOut(source) });
	if (result.status === "yielded" && result.id !== undefined) {
		const { id } = result;
		for (const until = time + EVAL_SECONDS; !endedEvals.has(id) && time < until; ) await step(0.1);
		result = endedEvals.get(id);
	}
	if (result === undefined) {
		failed = true;
		console.log(`✗ ${side}: ${brief(source)}\n  still waiting after ${EVAL_SECONDS} s of the game`);
		return;
	}
	// What the code printed comes with the next frame, and reads best above what it returned.
	await step(1 / 60);
	return result.status === "ok"
		? [true, String(result.values?.[0] ?? "")]
		: [false, result.message ?? JSON.stringify(result)];
}

// A whole script echoed back would bury what it printed.
const brief = (source: string) => {
	const [first = "", ...rest] = source.trim().split("\n");
	return first.length > 100 || rest.length > 0 ? `${first.slice(0, 100)} …` : first;
};

async function run(side: "server" | "client", source: string) {
	const [ok, text = ""] = (await finish(side, source)) ?? [];
	if (ok === true) console.log(`● ${side}: ${brief(source)}\n  → ${text || "nothing"}`);
	else if (ok === false) {
		errors++;
		console.log(`✗ ${side}: ${brief(source)}\n  ${withSources(text)}`);
	}
}

async function touch(target: string) {
	const [ok, text = ""] = (await finish("server", touchPart(target))) ?? [];
	if (ok === undefined) return;
	// What the code returned, written out: the part's path in quotes, or nil and why not.
	if (ok && text.startsWith('"')) {
		await step(0.5);
		console.log(`● touched ${text.slice(1, -1).replace(/\\(.)/g, "$1")}`);
	} else {
		failed = true;
		console.log(`✗ ${ok ? text.replace(/^nil, "([\s\S]*)"$/, "$1") : text}`);
	}
}

async function perform(action: Action) {
	switch (action.do) {
		case "wait":
			await step(action.seconds);
			break;
		case "key": {
			const known = await evaluate("client", isKey(action.key));
			if (known?.[0] !== true) {
				failed = true;
				console.log(`✗ "${action.key}" is no Enum.KeyCode, as W, Space or LeftShift are`);
				return;
			}
			await step(action.seconds, [{ type: "key", key: action.key, down: true }]);
			await step(0.1, [{ type: "key", key: action.key, down: false }]);
			break;
		}
		case "type":
			await step(0.1, [{ type: "text", text: action.text }]);
			break;
		case "click": {
			const point = /^(\d+)\s*,\s*(\d+)$/.exec(action.target);
			let x = Number(point?.[1]);
			let y = Number(point?.[2]);
			if (!point) {
				const found = await evaluate("client", findGui(action.target));
				if (found === undefined) return;
				if (found[0] !== true) {
					failed = true;
					console.log(`✗ nothing on screen is named or says "${action.target}". Buttons: ${found[1] || "none"}`);
					return;
				}
				[x, y] = [Number(found[1]), Number(found[2])];
			}
			await step(0.1, [{ type: "move", x, y }]);
			await step(0.1, [{ type: "down", button: 1, x, y }]);
			await step(0.3, [{ type: "up", button: 1, x, y }]);
			console.log(`● clicked ${action.target}`);
			break;
		}
		case "touch":
			await touch(action.target);
			break;
		case "shot":
			await shoot(action.name);
			break;
		case "eval":
			await run(action.side, action.source);
			break;
	}
}

if (moment === undefined) {
	await read();
	// A character spawns a moment after the player joins, and the first action may want it. A game
	// that spawns none starts after READY_SECONDS.
	const READY_SECONDS = 5;
	const READY =
		'local c = game:GetService("Players").LocalPlayer.Character return c ~= nil and c:FindFirstChild("HumanoidRootPart") ~= nil';
	while (time < READY_SECONDS && (await evaluate("client", READY))?.[0] !== true) await step(0.25);
} else {
	console.log(`⚑ flagged: ${noteOf(moment) || "(no note)"}`);
	console.log(`▣ ${shown(path.join(moment, "screenshot.png"))}  what was on screen`);
	// The replay plays every frame up to the flag, so a long game takes a while.
	replyMs = 600_000;
	const replayed = await read();
	replyMs = 60_000;
	// The replay answers with all its output at once, of which r-interface keeps only the last lines, and
	// says nothing about the rest.
	if ((replayed.output?.lines.length ?? 0) >= REPLY_LINES) {
		failed = true;
		console.log("✗ the game printed too much to show it all, and an earlier error may be among what's lost");
	}
	console.log(
		replayed.same
			? "● replayed to that moment: the screen is the same. After a fix, run this again to see it there."
			: `▣ ${shown(path.join(OUT, "replay.png"))}  the same moment with the code as it is now: open it, the screen differs`,
	);
}
for (const action of actions) {
	doing = `doing "${action.do}"`;
	await perform(action);
}
// An eval's own errors, and those of what it set off, come with the next frames.
doing = "finishing";
await step(0.2);
if (actions.length > 0 && actions.at(-1)?.do !== "shot") await shoot("end");
quitting = true;
player.stdin.end(`${JSON.stringify({ cmd: "quit" })}\n`);

for (const line of leftOutReport(leftOut, Boolean(process.env.ROBLOX_ASSET_DELIVERY_API_KEY))) console.log(line);
const seconds = time.toFixed(1);
if (errors === 0 && !failed) console.log(`✓ played ${seconds} s without an error`);
else if (errors > 0) console.log(`✗ played ${seconds} s with ${errors === 1 ? "an error" : `${errors} errors`}`);
else console.log(`✗ played ${seconds} s, but not everything could be done`);
process.exitCode = errors > 0 || failed ? 1 : 0;

// `mise run play`: plays the game offline in r-interface, the server and one player's client, with the world
// and the UI drawn, does what it is told, saves pictures and reports every script error. With
// --window it opens a window to play it by hand, and --flag goes back to a moment flagged there.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { contactSheet, readPng, writePng } from "../lib/contact-sheet.ts";
import { PROFILESTORE_NOISE, silent } from "../lib/engine.ts";
import { FLAGS, flagFor, flagsIn, noteOf, savedOnWindows, takeFlag } from "../lib/flags.ts";
import { gameModel, gameProjectOf, gameRoot } from "../lib/game.ts";
import { leftOutReport, type NotDrawn } from "../lib/left-out.ts";
import {
	ACTIONS,
	type Action,
	findGui,
	isKey,
	parseAction,
	pointOf,
	touchPart,
	writtenOut,
} from "../lib/play-actions.ts";
import { missingModule, staleOutput } from "../lib/stale-output.ts";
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

mise run doc play has examples: starting with a given save, changing the game's state, a held finger,
several pictures of one movement.

Takes --viewport <width>x<height> (960x540 by default). If the pictures show no text and the
character can't walk, Roblox Studio isn't installed here: both use its files. It needn't be open.`;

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
			if (!PROFILESTORE_NOISE.test(line)) to.write(`${line}\n`);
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

// The pictures this run takes again; another run's stay, as someone may still look at them.
const taken = actions.flatMap((action) => (action.do === "shot" ? [action.name] : []));
for (const name of [...taken.map((name) => `${name}.png`), "end.png", "all.png", "replay.png", "flag"])
	fs.rmSync(path.join(OUT, name), { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const withSources = sourceNamer(scriptsOf(project));
const model = gameModel();
const missing = new Set<string>();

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
	output?: { lines: { kind: string; message: string; side?: string; trace?: string }[] };
	times?: { notDrawn?: NotDrawn } | null;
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
const aside = (line: string) => {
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
// A command sent after it exited fails, which would hide why it exited.
player.stdin.on("error", () => {});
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
// r-interface keeps only a reply's last 5000 lines, and doesn't say when it lost some.
const REPLY_LINES = 5000;

function report(reply: Reply) {
	time = reply.time ?? time;
	for (const ended of reply.evals ?? []) if (ended.id !== undefined) endedEvals.set(ended.id, ended);
	const lines = reply.output?.lines ?? [];
	if (lines.length >= REPLY_LINES) {
		failed = true;
		console.log("✗ the game printed too much to show it all, and an earlier error may be among what's lost");
	}
	for (const { kind, side, message, trace } of lines) {
		if (PROFILESTORE_NOISE.test(message)) continue;
		if (kind === "error") errors++;
		const gone = missingModule(message, model);
		if (gone !== undefined) missing.add(gone);
		const label = kind === "print" || kind === "info" ? "" : `${kind === "missing" ? "not emulated offline" : kind}: `;
		console.log(`  [${side}] ${label}${foldPackageFrames(withSources(message)).replaceAll("\n", "\n    ")}`);
		const frames = gameTrace(trace, withSources);
		if (frames !== undefined) console.log(`    ${frames.replaceAll("\n", "\n    ")}`);
	}
}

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
				const { why, code } = silent(`the game, ${doing},`, replyMs / 1000);
				console.log(`✗ ${why}`);
				process.exit(code);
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

// In half seconds, so that a game which prints a lot stays under REPLY_LINES.
async function step(seconds: number, events: object[] = []) {
	let frames = Math.max(1, Math.round(seconds * 60));
	for (let first = true; frames > 0; first = false, frames -= 30) {
		await send({ cmd: "step", frames: Math.min(frames, 30), events: first ? events : [] });
	}
}

const pictures: string[] = [];

async function shoot(name: string) {
	const file = path.join(OUT, `${name}.png`);
	pictures.push(file);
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

/**
 * Where on the screen `target` is: a point, or the button or label with that name or text. With `pressing`, fails
 * when a press there would miss it.
 */
async function find(target: string, pressing = false): Promise<[number, number] | undefined> {
	const point = pointOf(target);
	if (point !== undefined) return point;
	const found = await evaluate("client", findGui(target, pressing));
	if (found === undefined) return undefined;
	if (found[0] === true) return [Number(found[1]), Number(found[2])];
	failed = true;
	console.log(
		found[2] === undefined
			? `✗ nothing on screen is named or says "${target}". Buttons: ${found[1] || "none"}`
			: `✗ "${target}" ${String(found[2])}`,
	);
	return undefined;
}

const DRAG_SECONDS = 1 / 3;
let mouse: [number, number] | undefined;
let held = false;

async function moveTo(to: [number, number], seconds: number) {
	const from = mouse ?? to;
	const steps = Math.max(1, Math.round(seconds * 30));
	for (let i = 1; i <= steps; i++) {
		const [x = 0, y = 0] = to.map((end, axis) => {
			const start = from[axis] ?? end;
			return Math.round(start + ((end - start) * i) / steps);
		});
		mouse = [x, y];
		await step(Math.min(seconds, 1 / 30), [{ type: "move", x, y }]);
	}
}

async function button(down: boolean, seconds: number) {
	const [x, y] = mouse ?? [0, 0];
	held = down;
	await step(seconds, [{ type: down ? "down" : "up", button: 1, x, y }]);
}

/** Presses the mouse at a point, unless an earlier press still holds it. */
async function press(at: [number, number]): Promise<boolean> {
	if (held) {
		failed = true;
		console.log('✗ the mouse is still pressed: "release" it first');
		return false;
	}
	await moveTo(at, 0);
	await step(0.1);
	await button(true, 0.1);
	return true;
}

async function perform(action: Action) {
	switch (action.do) {
		case "wait":
			await step(action.seconds);
			break;
		case "key": {
			for (const key of action.keys) {
				const known = await evaluate("client", isKey(key));
				if (known?.[0] !== true) {
					failed = true;
					console.log(`✗ "${key}" is no Enum.KeyCode, as W, Space or LeftShift are`);
					return;
				}
			}
			const all = (down: boolean) => action.keys.map((key) => ({ type: "key", key, down }));
			await step(action.seconds, all(true));
			await step(0.1, all(false));
			break;
		}
		case "type":
			await step(0.1, [{ type: "text", text: action.text }]);
			break;
		case "click": {
			const at = await find(action.target, true);
			if (at === undefined) return;
			if (!(await press(at))) return;
			await button(false, 0.3);
			console.log(`● clicked ${action.target}`);
			break;
		}
		case "drag": {
			const from = await find(action.from, true);
			const to = await find(action.to);
			if (from === undefined || to === undefined) return;
			if (!(await press(from))) return;
			await moveTo(to, DRAG_SECONDS);
			await step(0.1);
			await button(false, 0.3);
			console.log(`● dragged ${action.from} to ${action.to}`);
			break;
		}
		case "press": {
			const at = await find(action.target, true);
			if (at !== undefined && (await press(at))) console.log(`● pressed ${action.target}, and holding`);
			break;
		}
		case "move": {
			const to = await find(action.to);
			if (to === undefined) return;
			await moveTo(to, action.seconds);
			console.log(`● moved to ${action.to}`);
			break;
		}
		case "release":
			if (held) {
				await button(false, 0.3);
				console.log("● released");
			} else {
				failed = true;
				console.log('✗ nothing is pressed to release: "press" something first');
			}
			break;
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

const FALLS = `local c = game:GetService("Players").LocalPlayer.Character
	local root = c and c:FindFirstChild("HumanoidRootPart")
	local others = RaycastParams.new()
	others.FilterDescendantsInstances = { c }
	return root == nil or workspace:Raycast(root.Position, Vector3.new(0, -1000, 0), others) == nil`;
let falls = false;

if (moment === undefined) {
	await read();
	// A character spawns a moment after the player joins, and the first action may want it. A game
	// that spawns none starts after READY_SECONDS.
	const READY_SECONDS = 5;
	const READY =
		'local c = game:GetService("Players").LocalPlayer.Character return c ~= nil and c:FindFirstChild("HumanoidRootPart") ~= nil';
	while (time < READY_SECONDS && (await evaluate("client", READY))?.[0] !== true) await step(0.25);
	falls = time < READY_SECONDS && (await evaluate("client", FALLS))?.[0] === true;
} else {
	console.log(`⚑ flagged: ${noteOf(moment) || "(no note)"}`);
	console.log(`▣ ${shown(path.join(moment, "screenshot.png"))}  what was on screen`);
	// The replay plays every frame up to the flag, so a long game takes a while.
	replyMs = 600_000;
	const replayed = await read();
	replyMs = 60_000;
	console.log(
		replayed.same
			? "● replayed to that moment: the screen is the same. After a fix, run this again to see it there."
			: `▣ ${shown(path.join(OUT, "replay.png"))}  the same moment with the code as it is now: open it, the screen differs.\n  The replay repeats your user's keys and clicks, not where they led: if your change alters movement or timing, check the fix with actions instead.`,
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
// The game, or an action, may have made ground since.
if (falls && (await evaluate("client", FALLS))?.[0] === true)
	console.log(
		"! the player falls, as nothing is under them: offline there is no terrain and no map kept in Studio, only the parts the game's files and code make",
	);
const { times } = await send({ cmd: "stats" });
quitting = true;
player.stdin.end(`${JSON.stringify({ cmd: "quit" })}\n`);

if (pictures.length > 1) {
	const all = path.join(OUT, "all.png");
	try {
		fs.writeFileSync(all, writePng(contactSheet(pictures.map((file) => readPng(fs.readFileSync(file))))));
		console.log(`▦ ${shown(all)}  these ${pictures.length} pictures in one, in rows`);
	} catch {}
}
// What can't be drawn is the same run after run, so only a change is worth a line.
const leftOut = leftOutReport(times?.notDrawn, Boolean(process.env.ROBLOX_ASSET_DELIVERY_API_KEY)).join("\n");
const told = path.join(OUT, "left-out.txt");
if (leftOut !== "" && (!fs.existsSync(told) || fs.readFileSync(told, "utf8") !== leftOut)) console.log(leftOut);
fs.writeFileSync(told, leftOut);
if (missing.size > 0) {
	failed = true;
	console.log(
		`✗ the game waits for modules that never come, compiled from: ${[...missing].join(", ")}\n  ${staleOutput(model)}`,
	);
}
const seconds = time.toFixed(1);
if (errors === 0 && !failed) console.log(`✓ played ${seconds} s without an error`);
else if (errors > 0) console.log(`✗ played ${seconds} s with ${errors === 1 ? "an error" : `${errors} errors`}`);
else console.log(`✗ played ${seconds} s, but not everything could be done`);
process.exitCode = errors > 0 || failed ? 1 : 0;

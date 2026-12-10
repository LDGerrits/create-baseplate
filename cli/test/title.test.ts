import assert from "node:assert/strict";
import { test } from "node:test";
import { stripVTControlCharacters as plain } from "node:util";
import { playTitle, type Screen, titleFrames } from "../src/commands/create/title.ts";

const big = { columns: 100, rows: 40 };
const width = (frame: string) =>
	Math.max(
		...plain(frame)
			.split("\n")
			.map((line) => line.length),
	);
const height = (frame: string) => frame.split("\n").length;

function screen(options: Partial<Screen> = {}, types?: string) {
	const written: string[] = [];
	const keys = { handedOn: undefined as string | undefined, interrupted: false };
	const screen: Screen = {
		...big,
		colour: "full",
		animate: true,
		write: (text) => written.push(text),
		listen: (onKey) => {
			if (types !== undefined) onKey(Buffer.from(types));
			return (unread) => {
				keys.handedOn = unread.toString();
			};
		},
		interrupt: () => {
			keys.interrupted = true;
		},
		...options,
	};
	return { written, keys, screen };
}

test("the animation's frames are all the same size, so each draws over the last", () => {
	const frames = titleFrames(big, "full");
	assert.ok(frames.length > 10);
	for (const frame of frames) assert.equal(height(frame), height(frames[0] ?? ""));
});

test("nothing is wider or taller than the terminal", () => {
	for (const columns of [40, 55, 64, 80, 200]) {
		for (const rows of [5, 12, 18, 24, 60]) {
			for (const frame of titleFrames({ columns, rows }, "full")) {
				assert.ok(width(frame) < columns, `${columns}x${rows}: ${width(frame)} wide`);
				assert.ok(height(frame) < rows, `${columns}x${rows}: ${height(frame)} tall`);
			}
		}
	}
});

test("a short terminal gets the name without the plate", () => {
	const [tall] = titleFrames(big, "full").slice(-1);
	const [short] = titleFrames({ columns: 100, rows: 12 }, "full").slice(-1);
	assert.match(plain(tall ?? ""), /▀/);
	assert.doesNotMatch(plain(short ?? ""), /▀/);
	assert.match(plain(short ?? ""), /___/);
});

test("without full colour the name is printed once, still", () => {
	assert.equal(titleFrames(big, "basic").length, 1);
	assert.equal(titleFrames(big, "none").length, 1);
	assert.ok(!titleFrames(big, "none")[0]?.includes("\x1b"));
});

test("playing hides the cursor, draws over itself and ends with the cursor back", async () => {
	const run = screen();
	await playTitle(run.screen, 0);
	const out = run.written.join("");
	assert.ok(out.startsWith("\x1b[?25l"));
	assert.ok(out.endsWith("\x1b[?25h"));
	assert.ok(out.includes(`\x1b[${height(titleFrames(big, "full")[0] ?? "") - 1}A\r`), "moves back up");
});

test("where it shouldn't animate, only the last frame is written", async () => {
	const run = screen({ animate: false });
	await playTitle(run.screen, 0);
	assert.equal(run.written.length, 1);
	assert.ok(!run.written[0]?.includes("\x1b[?25"));
});

test("a key skips to the end, and what was typed reaches the first question", async () => {
	const run = screen({}, "my game\r");
	await playTitle(run.screen, 0);
	assert.equal(run.written.length, 3, "hide the cursor, the last frame, show the cursor");
	assert.equal(run.keys.handedOn, "my game\r");
	assert.equal(run.keys.interrupted, false);
});

test("Ctrl-C finishes the drawing, gives the terminal back and stops", async () => {
	const run = screen({}, "\x03");
	await playTitle(run.screen, 0);
	assert.equal(run.written.at(-1), "\x1b[?25h");
	assert.equal(run.keys.handedOn, "");
	assert.equal(run.keys.interrupted, true);
});

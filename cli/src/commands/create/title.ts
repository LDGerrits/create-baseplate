import pc from "picocolors";
import { mix, PLATE_ROWS, PLATE_WIDTH, platePixels, type Rgb } from "./plate.ts";

const NAME = String.raw` ___     _     ___   ___   ___   _        _     _____   ___
| _ )   /_\   / __| | __| | _ \ | |      /_\   |_   _| | __|
| _ \  / _ \  \__ \ | _|  |  _/ | |__   / _ \    | |   | _|
|___/ /_/ \_\ |___/ |___| |_|   |____| /_/ \_\   |_|   |___|`.split("\n");
const NAME_WIDTH = Math.max(...NAME.map((line) => line.length));

const GREEN: Rgb = [134, 199, 154];
const LIGHT: Rgb = [231, 234, 236];
const GREY: Rgb = [154, 162, 168];
const UNLIT: Rgb = [38, 54, 45];
const SHINE: Rgb = [244, 255, 247];

const BAND = 9;
const FRAMES = 26;
const FRAME_MS = 36;

export type Colour = "full" | "basic" | "none";

interface Size {
	columns: number;
	rows: number;
}

export interface Screen extends Size {
	colour: Colour;
	animate: boolean;
	write(text: string): void;
	/** Takes the keyboard without echoing it. The returned function gives it back, with the input nothing read. */
	listen(onKey: (data: Buffer) => void): (unread: Buffer) => void;
	interrupt(): void;
}

const nameColour = (at: number): Rgb => (at < 0.5 ? mix(GREEN, LIGHT, at * 2) : mix(LIGHT, GREY, (at - 0.5) * 2));

const fg = ([r, g, b]: Rgb) => `\x1b[38;2;${r};${g};${b}m`;
const bg = ([r, g, b]: Rgb) => `\x1b[48;2;${r};${g};${b}m`;

/** A band of light crosses the picture diagonally. Rows count double: a cell is twice as tall as wide. */
function sweep(progress: number, extent: number) {
	const front = progress * (extent + BAND * 3) - BAND;
	const position = (column: number, row: number) => column + row * 2;
	return {
		light(colour: Rgb, column: number, row: number): Rgb {
			const away = position(column, row) - front;
			const strength = Math.max(0, 1 - Math.abs(away) / BAND);
			const lit = mix(colour, SHINE, strength * 0.75);
			return away > 0 ? mix(UNLIT, lit, 0.1 + 0.9 * strength) : lit;
		},
		passed: (column: number, row: number) => (front - position(column, row)) / (BAND * 1.5),
	};
}

function frame(progress: number, withPlate: boolean): string {
	const indent = Math.floor((NAME_WIDTH - PLATE_WIDTH) / 2);
	const nameTop = withPlate ? PLATE_ROWS + 1 : 0;
	const { light, passed } = sweep(progress, NAME_WIDTH + (nameTop + NAME.length) * 2);
	const lines: string[] = [];
	if (withPlate) {
		const pixels = platePixels((x, y) => passed(indent + x, y / 2));
		for (let row = 0; row < PLATE_ROWS; row++) {
			let line = " ".repeat(indent);
			for (let column = 0; column < PLATE_WIDTH; column++) {
				const [top, bottom] = [pixels[row * 2]?.[column], pixels[row * 2 + 1]?.[column]];
				const lit = (colour: Rgb) => light(colour, indent + column, row);
				if (top && bottom) line += `${fg(lit(top))}${bg(lit(bottom))}▀\x1b[0m`;
				else if (top) line += `${fg(lit(top))}▀\x1b[0m`;
				else if (bottom) line += `${fg(lit(bottom))}▄\x1b[0m`;
				else line += " ";
			}
			lines.push(line);
		}
		lines.push("");
	}
	NAME.forEach((text, row) => {
		const painted = [...text].map((char, column) =>
			char === " " ? char : `${fg(light(nameColour(column / (NAME_WIDTH - 1)), column, nameTop + row))}${char}`,
		);
		lines.push(`${painted.join("")}\x1b[0m`);
	});
	return lines.join("\n");
}

/** The animation's frames, the last of which is what stays on screen. None where the name doesn't fit. */
export function titleFrames({ columns, rows }: Size, colour: Colour): string[] {
	if (columns < NAME_WIDTH + 2 || rows <= NAME.length) return [];
	if (colour !== "full") return [colour === "none" ? NAME.join("\n") : pc.green(NAME.join("\n"))];
	const withPlate = rows > PLATE_ROWS + 1 + NAME.length;
	return Array.from({ length: FRAMES }, (_, i) => frame((i + 1) / FRAMES, withPlate));
}

function terminal(): Screen {
	const { env, stdout } = process;
	const trueColour = /truecolor|24bit/i.test(env.COLORTERM ?? "") || env.WT_SESSION !== undefined;
	return {
		columns: stdout.columns ?? 80,
		rows: stdout.rows ?? 24,
		colour: !pc.isColorSupported ? "none" : trueColour ? "full" : "basic",
		animate: stdout.isTTY === true && env.CI === undefined && env.TERM !== "dumb",
		write: (text) => stdout.write(text),
		listen(onKey) {
			const { stdin } = process;
			if (!stdin.isTTY) return () => {};
			stdin.setRawMode(true);
			stdin.on("data", onKey);
			stdin.resume();
			return (unread) => {
				stdin.off("data", onKey);
				stdin.pause();
				stdin.setRawMode(false);
				if (unread.length > 0) stdin.unshift(unread);
			};
		},
		interrupt: () => process.exit(130),
	};
}

const HIDE_CURSOR = "\x1b[?25l";
const SHOW_CURSOR = "\x1b[?25h";
const CTRL_C = 0x03;

export async function playTitle(screen: Screen = terminal(), delay = FRAME_MS): Promise<void> {
	const frames = titleFrames(screen, screen.colour);
	const last = frames.at(-1);
	if (last === undefined) return;
	if (!screen.animate || frames.length === 1) {
		screen.write(`${last}\n\n`);
		return;
	}
	// Echoed keys would land in the middle of the drawing, so they're held until it's done.
	const typed: Buffer[] = [];
	const release = screen.listen((data) => typed.push(data));
	screen.write(HIDE_CURSOR);
	try {
		const up = `\x1b[${last.split("\n").length - 1}A\r`;
		for (const next of frames.slice(0, -1)) {
			if (typed.length > 0) break;
			screen.write(next + up);
			await new Promise((resolve) => setTimeout(resolve, delay));
		}
		screen.write(`${last}\n\n`);
	} finally {
		screen.write(SHOW_CURSOR);
		const input = Buffer.concat(typed);
		const interrupted = input.includes(CTRL_C);
		release(interrupted ? Buffer.alloc(0) : input);
		if (interrupted) screen.interrupt();
	}
}

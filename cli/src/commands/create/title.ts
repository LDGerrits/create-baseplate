import pc from "picocolors";

const TITLE = String.raw` ___     _     ___   ___   ___   _        _     _____   ___
| _ )   /_\   / __| | __| | _ \ | |      /_\   |_   _| | __|
| _ \  / _ \  \__ \ | _|  |  _/ | |__   / _ \    | |   | _|
|___/ /_/ \_\ |___/ |___| |_|   |____| /_/ \_\   |_|   |___|`;

type Rgb = readonly [number, number, number];

/** Grass green to the baseplate's light grey, then its dark grey: the docs site's colours. */
const GREEN: Rgb = [134, 199, 154];
const LIGHT: Rgb = [231, 234, 236];
const GREY: Rgb = [154, 162, 168];

const mix = (from: Rgb, to: Rgb, t: number): Rgb => [
	Math.round(from[0] + (to[0] - from[0]) * t),
	Math.round(from[1] + (to[1] - from[1]) * t),
	Math.round(from[2] + (to[2] - from[2]) * t),
];

const colourAt = (at: number): Rgb => (at < 0.5 ? mix(GREEN, LIGHT, at * 2) : mix(LIGHT, GREY, (at - 0.5) * 2));

/** The title shown before the questions, in a gradient where the terminal has true colour. */
export function renderTitle(columns = process.stdout.columns ?? 80): string | undefined {
	const lines = TITLE.split("\n");
	const width = Math.max(...lines.map((line) => line.length));
	if (columns < width + 2) return undefined;
	const trueColour = /truecolor|24bit/i.test(process.env.COLORTERM ?? "");
	if (!pc.isColorSupported) return `${TITLE}\n`;
	if (!trueColour) return `${pc.green(TITLE)}\n`;
	const paint = (line: string) =>
		[...line]
			.map((char, x) => {
				if (char === " ") return char;
				const [r, g, b] = colourAt(x / (width - 1));
				return `\x1b[38;2;${r};${g};${b}m${char}`;
			})
			.join("");
	return `${lines.map(paint).join("\n")}\x1b[39m\n`;
}

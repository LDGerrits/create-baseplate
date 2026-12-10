/** A baseplate seen from a corner, drawn two pixels to a character cell. */
export type Rgb = readonly [number, number, number];

export const PLATE_WIDTH = 48;
export const PLATE_ROWS = 14;
const PIXEL_ROWS = PLATE_ROWS * 2;

const HALF_WIDTH = 23;
const HALF_HEIGHT = 11.5;
const THICKNESS = 3;
const CENTRE = PLATE_WIDTH / 2;
const TOP = 2;
const STUDS = 4;
const STUD = { rx: 2.7, ry: 1.45, height: 1.8 };

const TOP_FACE: Rgb = [92, 168, 118];
const LEFT_FACE: Rgb = [58, 116, 81];
const RIGHT_FACE: Rgb = [41, 86, 60];
const STUD_TOP: Rgb = [150, 214, 170];
const STUD_SIDE: Rgb = [50, 104, 73];

export const mix = (from: Rgb, to: Rgb, t: number): Rgb => [
	Math.round(from[0] + (to[0] - from[0]) * t),
	Math.round(from[1] + (to[1] - from[1]) * t),
	Math.round(from[2] + (to[2] - from[2]) * t),
];

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** Overshoots a little before settling, so a stud pops. */
const pop = (t: number) => {
	const x = clamp(t) - 1;
	return 1 + x * x * (2.7 * x + 1.7);
};

function slabAt(x: number, y: number): Rgb | undefined {
	const across = (x - CENTRE) / HALF_WIDTH;
	if (Math.abs(across) > 1) return undefined;
	const reach = (1 - Math.abs(across)) * HALF_HEIGHT;
	const middle = TOP + HALF_HEIGHT;
	if (Math.abs(y - middle) <= reach) return TOP_FACE;
	if (y > middle && y - middle <= reach + THICKNESS) return across < 0 ? LEFT_FACE : RIGHT_FACE;
	return undefined;
}

const studs = Array.from({ length: STUDS * STUDS }, (_, i) => {
	const u = ((i % STUDS) + 0.5) / STUDS;
	const v = (Math.floor(i / STUDS) + 0.5) / STUDS;
	return { x: CENTRE + (u - v) * HALF_WIDTH, y: TOP + (u + v) * HALF_HEIGHT };
}).sort((a, b) => a.y - b.y);

const inEllipse = (dx: number, dy: number) => (dx / STUD.rx) ** 2 + (dy / STUD.ry) ** 2 <= 1;

/**
 * The plate's pixels. `raised` says how far up the stud at a place on the canvas is, from 0 (flat)
 * to 1.
 */
export function platePixels(raised: (x: number, y: number) => number): (Rgb | undefined)[][] {
	const pixels = Array.from({ length: PIXEL_ROWS }, (_, row) =>
		Array.from({ length: PLATE_WIDTH }, (_, column) => slabAt(column + 0.5, row + 0.5)),
	);
	for (const stud of studs) {
		const height = STUD.height * pop(raised(stud.x, stud.y));
		if (height <= 0.2) continue;
		pixels.forEach((line, row) => {
			line.forEach((_, column) => {
				const dx = column + 0.5 - stud.x;
				const y = row + 0.5;
				if (inEllipse(dx, y - (stud.y - height))) line[column] = STUD_TOP;
				else if (
					Math.abs(dx) <= STUD.rx &&
					y >= stud.y - height &&
					(inEllipse(dx, y - stud.y) || (y <= stud.y && Math.abs(dx) <= STUD.rx * 0.9))
				)
					line[column] = STUD_SIDE;
			});
		});
	}
	return pixels;
}

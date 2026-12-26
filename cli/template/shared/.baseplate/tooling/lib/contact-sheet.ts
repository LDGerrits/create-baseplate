// One picture of several, in rows, so that a run of `mise run play` can be looked at in one go. Reads and writes
// the only PNGs it meets, r-interface's: 8 bits a channel, not interlaced.
import zlib from "node:zlib";

export interface Picture {
	width: number;
	height: number;
	/** Three bytes a pixel. */
	pixels: Buffer;
}

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
/** About as wide as an agent sees a picture without it being scaled down. */
const SHEET_WIDTH = 1560;
const GAP = 4;

export function readPng(file: Buffer): Picture {
	let width = 0;
	let height = 0;
	let channels = 0;
	const data: Buffer[] = [];
	for (let at = SIGNATURE.length; at < file.length; ) {
		const length = file.readUInt32BE(at);
		const type = file.toString("latin1", at + 4, at + 8);
		const body = file.subarray(at + 8, at + 8 + length);
		if (type === "IHDR") {
			width = body.readUInt32BE(0);
			height = body.readUInt32BE(4);
			channels = { 2: 3, 6: 4 }[body[9] ?? 0] ?? 0;
			if (body[8] !== 8 || channels === 0 || body[12] !== 0) throw new Error("not a kind of PNG this reads");
		} else if (type === "IDAT") data.push(body);
		else if (type === "IEND") break;
		at += length + 12;
	}
	const raw = zlib.inflateSync(Buffer.concat(data));
	const stride = width * channels;
	const lines = Buffer.alloc(stride * height);
	const pixels = Buffer.alloc(width * height * 3);
	for (let y = 0; y < height; y++) {
		const from = y * (stride + 1);
		const filter = raw[from];
		for (let x = 0; x < stride; x++) {
			const at = y * stride + x;
			const left = x >= channels ? (lines[at - channels] ?? 0) : 0;
			const up = y > 0 ? (lines[at - stride] ?? 0) : 0;
			const corner = x >= channels && y > 0 ? (lines[at - stride - channels] ?? 0) : 0;
			lines[at] = (raw[from + 1 + x] ?? 0) + predicted(filter, left, up, corner);
		}
		for (let x = 0; x < width; x++)
			lines.copy(pixels, (y * width + x) * 3, y * stride + x * channels, y * stride + x * channels + 3);
	}
	return { width, height, pixels };
}

/** What each of PNG's line filters took off a byte. */
function predicted(filter: number | undefined, left: number, up: number, corner: number): number {
	if (filter === 1) return left;
	if (filter === 2) return up;
	if (filter === 3) return (left + up) >> 1;
	if (filter !== 4) return 0;
	const guess = left + up - corner;
	const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
	return a <= b && a <= c ? left : b <= c ? up : corner;
}

export function writePng({ width, height, pixels }: Picture): Buffer {
	const chunk = (type: string, body: Buffer) => {
		const all = Buffer.alloc(body.length + 12);
		all.writeUInt32BE(body.length, 0);
		all.write(type, 4, "latin1");
		body.copy(all, 8);
		all.writeUInt32BE(zlib.crc32(all.subarray(4, body.length + 8)), body.length + 8);
		return all;
	};
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header[8] = 8;
	header[9] = 2;
	const lines = Buffer.alloc((width * 3 + 1) * height);
	for (let y = 0; y < height; y++) pixels.copy(lines, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3);
	return Buffer.concat([
		SIGNATURE,
		chunk("IHDR", header),
		chunk("IDAT", zlib.deflateSync(lines)),
		chunk("IEND", Buffer.alloc(0)),
	]);
}

/** The pictures in rows, in order, each scaled down to fit. */
export function contactSheet(pictures: Picture[]): Picture {
	const columns = Math.min(3, Math.ceil(Math.sqrt(pictures.length)));
	const widest = Math.max(...pictures.map((one) => one.width));
	const highest = Math.max(...pictures.map((one) => one.height));
	const scale = Math.min(1, (SHEET_WIDTH - GAP * (columns - 1)) / columns / widest);
	const [cellWidth, cellHeight] = [Math.floor(widest * scale), Math.floor(highest * scale)];
	const width = columns * (cellWidth + GAP) - GAP;
	const height = Math.ceil(pictures.length / columns) * (cellHeight + GAP) - GAP;
	const pixels = Buffer.alloc(width * height * 3, 30);
	for (const [index, one] of pictures.entries()) {
		const left = (index % columns) * (cellWidth + GAP);
		const top = Math.floor(index / columns) * (cellHeight + GAP);
		for (let y = 0; y < Math.floor(one.height * scale); y++) {
			for (let x = 0; x < Math.floor(one.width * scale); x++)
				average(one, x, y, scale, pixels, ((top + y) * width + left + x) * 3);
		}
	}
	return { width, height, pixels };
}

/** Writes the average of the pixels that this one of the scaled picture covers. */
function average(from: Picture, x: number, y: number, scale: number, to: Buffer, at: number) {
	const [x0, y0] = [Math.floor(x / scale), Math.floor(y / scale)];
	const x1 = Math.max(x0 + 1, Math.min(from.width, Math.floor((x + 1) / scale)));
	const y1 = Math.max(y0 + 1, Math.min(from.height, Math.floor((y + 1) / scale)));
	const count = (x1 - x0) * (y1 - y0);
	for (let channel = 0; channel < 3; channel++) {
		let sum = 0;
		for (let row = y0; row < y1; row++) {
			for (let column = x0; column < x1; column++) sum += from.pixels[(row * from.width + column) * 3 + channel] ?? 0;
		}
		to[at + channel] = Math.round(sum / count);
	}
}

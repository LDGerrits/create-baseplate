import assert from "node:assert/strict";
import { test } from "node:test";
import zlib from "node:zlib";
import { contactSheet, type Picture, readPng, writePng } from "./contact-sheet.ts";

const plain = (width: number, height: number, color: [number, number, number]): Picture => ({
	width,
	height,
	pixels: Buffer.from(Array.from({ length: width * height }, () => color).flat()),
});
const pixel = ({ width, pixels }: Picture, x: number, y: number) => [
	...pixels.subarray((y * width + x) * 3, (y * width + x) * 3 + 3),
];

test("a PNG it writes reads back the same, and each line filter is undone", () => {
	const picture = { width: 2, height: 2, pixels: Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 250, 251, 252]) };
	assert.deepEqual(readPng(writePng(picture)), picture);

	// Two pixels of 10, 20, 30, 255 in five lines, each line with another filter.
	const lines = [
		[0, 10, 20, 30, 255, 10, 20, 30, 255],
		[1, 10, 20, 30, 255, 0, 0, 0, 0],
		[2, 0, 0, 0, 0, 0, 0, 0, 0],
		[3, 5, 10, 15, 128, 0, 0, 0, 0],
		[4, 0, 0, 0, 0, 0, 0, 0, 0],
	];
	const file = writePng(plain(2, 5, [0, 0, 0]));
	file[25] = 6;
	const at = file.indexOf("IDAT");
	const data = zlib.deflateSync(Buffer.from(lines.flat()));
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length);
	const filtered = Buffer.concat([file.subarray(0, at - 4), length, Buffer.from("IDAT"), data, Buffer.alloc(4)]);
	assert.deepEqual(readPng(filtered), plain(2, 5, [10, 20, 30]));
});

test("the pictures stand in rows in their order, scaled down to a sheet that can be read whole", () => {
	const colors: [number, number, number][] = [
		[200, 0, 0],
		[0, 200, 0],
		[0, 0, 200],
	];
	const sheet = contactSheet(colors.map((color) => plain(960, 540, color)));
	assert.ok(sheet.width <= 1560 && sheet.width > 1500, `${sheet.width}`);
	const [right, bottom] = [sheet.width - 10, sheet.height - 10];
	assert.deepEqual(pixel(sheet, 10, 10), colors[0]);
	assert.deepEqual(pixel(sheet, right, 10), colors[1]);
	assert.deepEqual(pixel(sheet, 10, bottom), colors[2]);
	assert.deepEqual(pixel(sheet, right, bottom), [30, 30, 30]);
	assert.equal(
		contactSheet([plain(100, 50, [1, 1, 1]), plain(100, 50, [2, 2, 2])]).width,
		204,
		"small ones keep their size",
	);
});

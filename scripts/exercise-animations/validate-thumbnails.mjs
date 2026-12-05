import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { crc32, inflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { readCatalog } from "./catalog.mjs";

const directory =
	process.argv[2] ??
	fileURLToPath(
		new URL("../../apps/web/assets/exercise-thumbnails", import.meta.url),
	);
const expected = new Set((await readCatalog()).map(({ id }) => id + ".png"));
const actual = new Set(await fs.readdir(directory));
const missing = [...expected].filter((file) => !actual.has(file));
const extra = [...actual].filter((file) => !expected.has(file));
if (missing.length || extra.length)
	throw Error(
		"Missing: " + missing.join(", ") + "; unexpected: " + extra.join(", "),
	);

// Check the complete PNG stream, not just the dimensions in IHDR.
// Decode non-interlaced RGBA scanlines so transparency and image uniqueness
// do not depend on the encoder or PNG metadata.
function paeth(a, b, c) {
	const p = a + b - c;
	const da = Math.abs(p - a),
		db = Math.abs(p - b),
		dc = Math.abs(p - c);
	return da <= db && da <= dc ? a : db <= dc ? b : c;
}

function decodePixels(data, file) {
	const idat = [];
	let offset = 8;
	let ended = false;
	while (offset + 12 <= data.length) {
		const length = data.readUInt32BE(offset);
		const end = offset + 8 + length;
		if (
			end + 4 > data.length ||
			crc32(data.subarray(offset + 4, end)) !== data.readUInt32BE(end)
		)
			throw Error("Invalid PNG chunk: " + file);
		const type = data.toString("ascii", offset + 4, offset + 8);
		if (type === "IDAT") idat.push(data.subarray(offset + 8, end));
		offset = end + 4;
		if (type === "IEND") {
			ended = length === 0;
			break;
		}
	}
	if (!ended || offset !== data.length || !idat.length)
		throw Error("Incomplete PNG: " + file);
	const scanline = 128 * 4 + 1;
	const raw = inflateSync(Buffer.concat(idat), {
		maxOutputLength: 128 * scanline,
	});
	if (raw.length !== 128 * scanline)
		throw Error("Invalid PNG pixel data: " + file);
	const stride = 128 * 4;
	const pixels = Buffer.alloc(128 * stride);
	let opaque = 0;
	for (let y = 0; y < 128; y++) {
		const filter = raw[y * scanline];
		if (filter > 4) throw Error("Invalid PNG filter: " + file);
		for (let x = 0; x < stride; x++) {
			const index = y * stride + x;
			const a = x >= 4 ? pixels[index - 4] : 0;
			const b = y > 0 ? pixels[index - stride] : 0;
			const c = x >= 4 && y > 0 ? pixels[index - stride - 4] : 0;
			const predictor = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter];
			pixels[index] = (raw[y * scanline + x + 1] + predictor) & 255;
			if (x % 4 !== 3) continue;
			const alpha = pixels[index];
			const column = x >> 2;
			if (alpha >= 250) opaque++;
			if ((column < 4 || column >= 124 || y < 4 || y >= 124) && alpha !== 0)
				throw Error("Non-transparent thumbnail border: " + file);
		}
	}
	if (opaque < 250) throw Error("Empty thumbnail: " + file);
	return pixels;
}

const hashes = new Map();
let bytes = 0;
for (const file of expected) {
	const data = await fs.readFile(path.join(directory, file));
	if (
		data.length < 33 ||
		data.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
		data.toString("ascii", 12, 16) !== "IHDR" ||
		data.readUInt32BE(16) !== 128 ||
		data.readUInt32BE(20) !== 128 ||
		data[24] !== 8 ||
		data[25] !== 6 ||
		data[26] !== 0 ||
		data[27] !== 0 ||
		data[28] !== 0
	)
		throw Error("Expected 128 × 128 RGBA PNG: " + file);
	const pixels = decodePixels(data, file);
	const hash = createHash("sha256").update(pixels).digest("hex");
	if (hashes.has(hash))
		throw Error("Duplicate thumbnail: " + file + " and " + hashes.get(hash));
	hashes.set(hash, file);
	bytes += data.length;
}
console.log(
	`Validated ${expected.size} exercise thumbnails (${(bytes / 1024 / 1024).toFixed(1)} MiB)`,
);

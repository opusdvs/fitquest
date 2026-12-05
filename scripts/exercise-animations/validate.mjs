import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readCatalog } from "./catalog.mjs";

const assets =
	process.argv[2] ??
	fileURLToPath(
		new URL("../../apps/web/assets/exercise-animations", import.meta.url),
	);
const catalog = await readCatalog();
const expected = new Set(
	catalog.flatMap(({ stem }) => [stem + ".png", stem + ".webm"]),
);
const actual = new Set(
	(await fs.readdir(assets)).filter(
		(file) => file.endsWith(".png") || file.endsWith(".webm"),
	),
);
const missing = [...expected].filter((file) => !actual.has(file));
const extra = [...actual].filter((file) => !expected.has(file));
if (missing.length || extra.length)
	throw Error(
		"Missing: " + missing.join(", ") + "; unexpected: " + extra.join(", "),
	);
let bytes = 0;
const videoHashes = new Map();
for (const file of expected) {
	const data = await fs.readFile(path.join(assets, file));
	bytes += data.length;
	if (file.endsWith(".webm")) {
		const hash = createHash("sha256").update(data).digest("hex");
		if (videoHashes.has(hash))
			throw Error("Duplicated clip: " + file + " and " + videoHashes.get(hash));
		videoHashes.set(hash, file);
	}
	if (file.endsWith(".png")) {
		if (
			data.length < 33 ||
			data.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
			data.readUInt32BE(16) !== 768 ||
			data.readUInt32BE(20) !== 432
		)
			throw Error("Invalid poster: " + file);
	} else if (
		data.length < 1000 ||
		data.subarray(0, 4).toString("hex") !== "1a45dfa3"
	) {
		throw Error("Invalid WebM: " + file);
	}
}
console.log(
	`Validated ${catalog.length} exercise animations and posters (${(bytes / 1024 / 1024).toFixed(1)} MiB)`,
);

import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readCatalog, selectOrdinals } from "./catalog.mjs";

const assets = process.argv[2],
	ffmpeg = process.argv[3],
	output = process.argv[5];
if (!assets || !ffmpeg)
	throw Error(
		"Usage: node verify-frames.mjs <assets> <ffmpeg executable> [ordinals] [review directory]",
	);
const selection = selectOrdinals(process.argv[4] ?? "all");
const catalog = (await readCatalog()).filter(({ ordinal }) =>
	selection.has(ordinal),
);
const execute = promisify(execFile);
const temp = await fs.mkdtemp(path.join(os.tmpdir(), "fq-animation-decode-"));
const isometric = new Set([245, 246, 256, 267, 268, 275]);
const failures = [];
try {
	if (output) await fs.mkdir(output, { recursive: true });
	for (const { ordinal, stem } of catalog) {
		try {
			const { stderr } = await execute(
				ffmpeg,
				[
					"-hide_banner",
					"-xerror",
					"-i",
					path.join(assets, stem + ".webm"),
					"-vf",
					"scale=384:216",
					"-r",
					"4",
					"-y",
					path.join(temp, "%03d.png"),
				],
				{ timeout: 30000 },
			);
			const stream = stderr
				.split("\n")
				.find(
					(line) => line.includes("Stream #0:0") && line.includes("Video:"),
				);
			if (
				!stream ||
				!stream.includes("768x432") ||
				!stream.includes("24 fps") ||
				/Stream #0:\d+.*Audio:/.test(stderr)
			)
				throw Error("Unexpected video dimensions, frame rate, or audio track");
			const frames = (await fs.readdir(temp))
				.filter((file) => file.endsWith(".png"))
				.sort();
			if (frames.length < 10) throw Error("Too few decoded frames");
			const hashes = new Set();
			for (const file of frames) {
				hashes.add(
					createHash("sha256")
						.update(await fs.readFile(path.join(temp, file)))
						.digest("hex"),
				);
			}
			if (!isometric.has(ordinal) && hashes.size < 3)
				throw Error("Insufficient visible frame variation");
			if (output) {
				for (const [i, phase] of [0, 0.23, 0.47, 0.71, 0.96].entries()) {
					const frame = frames[Math.round(phase * (frames.length - 1))];
					await fs.copyFile(
						path.join(temp, frame),
						path.join(
							output,
							String(ordinal).padStart(3, "0") + "-" + i + ".png",
						),
					);
				}
			}
			console.log(
				ordinal,
				"decoded",
				frames.length,
				"sampled frames,",
				hashes.size,
				"unique",
			);
		} catch (error) {
			failures.push({ ordinal, error: String(error) });
		} finally {
			for (const file of await fs.readdir(temp))
				await fs.rm(path.join(temp, file));
		}
	}
	if (failures.length) throw Error(JSON.stringify(failures, null, 2));
	console.log(
		"Decoded all " +
			catalog.length +
			" clips at 24 fps, 768x432, no audio; sampled frame variation checked",
	);
} finally {
	await fs.rm(temp, { recursive: true, force: true });
}

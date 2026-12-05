import { chromium } from "../../apps/web/node_modules/@playwright/test/index.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { readCatalog, selectOrdinals } from "./catalog.mjs";

const assets =
	process.argv[2] ??
	fileURLToPath(
		new URL("../../apps/web/assets/exercise-animations", import.meta.url),
	);
const selection = selectOrdinals(process.argv[3] ?? "all");
const catalog = (await readCatalog()).filter(({ ordinal }) =>
	selection.has(ordinal),
);
const names = new Set(
	catalog.flatMap((item) => [item.stem + ".webm", item.stem + ".png"]),
);
const server = http.createServer(async (req, res) => {
	const file = new URL(req.url, "http://localhost").pathname.slice(1);
	if (!file) {
		res
			.writeHead(200, { "Content-Type": "text/html" })
			.end('<!doctype html><html lang="en"><body></body></html>');
		return;
	}
	if (!names.has(file)) {
		res.writeHead(404).end();
		return;
	}
	try {
		const data = await fs.readFile(path.join(assets, file));
		res
			.writeHead(200, {
				"Content-Type": file.endsWith(".webm") ? "video/webm" : "image/png",
				"Content-Length": data.length,
			})
			.end(data);
	} catch {
		res.writeHead(404).end();
	}
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
	browser = await chromium.launch({
		headless: true,
		chromiumSandbox: true,
		executablePath: chromium.executablePath(),
	});
	const page = await browser.newPage();
	await page.goto("http://127.0.0.1:" + server.address().port + "/");
	const failures = [];
	const durations = [];
	for (let offset = 0; offset < catalog.length; offset += 6) {
		const batch = catalog.slice(offset, offset + 6);
		const results = await page.evaluate(
			async (items) => {
				async function probe(item) {
					const video = document.createElement("video");
					video.preload = "auto";
					video.muted = true;
					video.width = 192;
					video.height = 108;
					document.body.append(video);
					const awaitEvent = (event, timeout = 12000) =>
						new Promise((resolve, reject) => {
							const timer = setTimeout(
								() => reject(Error(event + " timeout")),
								timeout,
							);
							video.addEventListener(
								event,
								() => {
									clearTimeout(timer);
									resolve();
								},
								{ once: true },
							);
							video.addEventListener(
								"error",
								() => {
									clearTimeout(timer);
									reject(Error(video.error?.message || "media error"));
								},
								{ once: true },
							);
						});
					try {
						const poster = new Image();
						poster.src = "/" + item.stem + ".png";
						await poster.decode();
						if (poster.naturalWidth !== 768 || poster.naturalHeight !== 432)
							throw Error("Bad poster dimensions");
						const loaded = awaitEvent("loadeddata");
						video.src = "/" + item.stem + ".webm";
						await loaded;
						const { videoWidth, videoHeight, duration } = video;
						if (
							videoWidth !== 768 ||
							videoHeight !== 432 ||
							!Number.isFinite(duration) ||
							duration < 2.5 ||
							duration > 5
						)
							throw Error(
								"Bad metadata " + [videoWidth, videoHeight, duration],
							);
						const canvas = document.createElement("canvas");
						canvas.width = 96;
						canvas.height = 54;
						const ctx = canvas.getContext("2d");
						for (const phase of [0, 0.23, 0.47, 0.71, 0.96]) {
							if (phase !== 0) {
								const seeked = awaitEvent("seeked");
								video.currentTime = duration * phase;
								await seeked;
							}
							let contrast = 0;
							// The loadeddata/seeked event can precede the compositor's first paint.
							for (let attempt = 0; attempt < 5 && contrast < 1000; attempt++) {
								await new Promise((resolve) => setTimeout(resolve, 30));
								ctx.drawImage(video, 0, 0, 96, 54);
								const values = ctx.getImageData(0, 0, 96, 54).data;
								contrast = 0;
								for (let i = 4; i < values.length; i += 4) {
									for (let channel = 0; channel < 3; channel++) {
										contrast += Math.abs(values[i + channel] - values[channel]);
									}
								}
							}
							if (contrast < 1000) throw Error("Empty frame at phase " + phase);
						}
						return { ordinal: item.ordinal, duration };
					} catch (error) {
						return { ordinal: item.ordinal, error: String(error) };
					} finally {
						video.removeAttribute("src");
						video.load();
						video.remove();
					}
				}
				return Promise.all(items.map(probe));
			},
			batch.map(({ ordinal, stem }) => ({ ordinal, stem })),
		);
		failures.push(...results.filter((result) => result.error));
		durations.push(
			...results
				.filter((result) => !result.error)
				.map((result) => result.duration),
		);
		console.log(
			"Decoded",
			Math.min(offset + batch.length, catalog.length),
			"of",
			catalog.length,
		);
	}
	if (failures.length) throw Error(JSON.stringify(failures, null, 2));
	console.log(
		`All ${catalog.length} WebM clips and PNG posters decoded; video seeking passed at four positions (${Math.min(...durations).toFixed(2)}–${Math.max(...durations).toFixed(2)} s)`,
	);
} finally {
	await browser?.close();
	server.close();
}

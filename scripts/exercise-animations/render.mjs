import { chromium } from "../../apps/web/node_modules/@playwright/test/index.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { readCatalog, selectOrdinals } from "./catalog.mjs";
import { thumbnailPhase } from "./thumbnail-poses.mjs";

const source = path.dirname(fileURLToPath(import.meta.url));
const workspace = path.resolve(process.argv[2] ?? "");
const output = path.resolve(process.argv[3] ?? "");
const mode = process.argv[4] ?? "video";
const selection = selectOrdinals(process.argv[5] ?? "all");
const resume = process.argv.includes("--resume");
const optimized = process.argv.includes("--optimized");
if (
	!process.argv[2] ||
	!process.argv[3] ||
	!["video", "preview", "thumbnail"].includes(mode)
) {
	throw new Error(
		"Usage: node render.mjs <asset workspace> <output directory> [video|preview|thumbnail] [ordinals] [--optimized] [--resume]",
	);
}
const paths = {
	"/scene.html": path.join(source, "scene.html"),
	"/scene.mjs": path.join(source, "scene.mjs"),
	"/human.glb": path.join(workspace, "human.glb"),
	...Object.fromEntries(
		["upper", "arms-core", "lower", "cardio"].map((name) => [
			"/" + name + ".mjs",
			path.join(source, name + ".mjs"),
		]),
	),
};
const types = {
	".html": "text/html",
	".mjs": "text/javascript",
	".js": "text/javascript",
	".glb": "model/gltf-binary",
};
// Only serve the local scene and its offline rendering inputs.
const server = http.createServer(async (req, res) => {
	const url = new URL(req.url, "http://localhost");
	let target = paths[url.pathname];
	const tree = ["/package/", "/webm-muxer/", "/meshoptimizer/"].find((prefix) =>
		url.pathname.startsWith(prefix),
	);
	if (tree) {
		const base = path.resolve(workspace, tree.slice(1));
		target = path.resolve(workspace, "." + url.pathname);
		if (!target.startsWith(base + "/")) target = undefined;
	}
	if (!target || !types[path.extname(target)]) {
		res.writeHead(404).end();
		return;
	}
	try {
		const content = await fs.readFile(target);
		res.writeHead(200, { "Content-Type": types[path.extname(target)] });
		res.end(content);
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
	const page = await browser.newPage({
		viewport: { width: 768, height: 432 },
		deviceScaleFactor: 1,
	});
	page.on("pageerror", (error) => console.error(error));
	page.on("console", (message) => {
		if (message.text().startsWith("Render mesh")) console.log(message.text());
	});
	await page.goto(
		"http://127.0.0.1:" +
			server.address().port +
			"/scene.html" +
			"?" +
			new URLSearchParams({
				...(optimized ? { mesh: "optimized" } : {}),
				...(mode === "thumbnail" ? { thumbnail: "1" } : {}),
			}),
	);
	await page.waitForFunction(() => window.ready === true, undefined, {
		timeout: 30000,
	});
	await fs.mkdir(output, { recursive: true });
	const items = (await readCatalog()).filter((item) =>
		selection.has(item.ordinal),
	);
	const failures = [];
	for (const { ordinal, id, stem, name } of items) {
		const thumbnail = path.join(output, id + ".png");
		const poster = path.join(output, stem + ".png"),
			video = path.join(output, stem + ".webm");
		if (mode === "video" && resume) {
			const ready = await Promise.all(
				[poster, video].map(async (file) => {
					try {
						return (await fs.stat(file)).size > 0;
					} catch {
						return false;
					}
				}),
			);
			const interrupted = await Promise.all(
				[video + ".tmp", path.join(output, stem + ".tmp.png")].map(
					async (file) => {
						try {
							await fs.stat(file);
							return true;
						} catch (error) {
							if (error.code !== "ENOENT") throw error;
							return false;
						}
					},
				),
			);
			if (ready.every(Boolean) && !interrupted.some(Boolean)) {
				console.log(ordinal, "already rendered");
				continue;
			}
		}
		let videoReplaced = false;
		try {
			const seconds = await page.evaluate(
				(ordinal) => window.selectExercise(ordinal),
				ordinal,
			);
			if (mode === "thumbnail") {
				const data = await page.evaluate(
					([ordinal, phase]) => window.thumbnail(ordinal, phase),
					[ordinal, thumbnailPhase(ordinal)],
				);
				await fs.writeFile(thumbnail + ".tmp", Buffer.from(data, "base64"));
				await fs.rename(thumbnail + ".tmp", thumbnail);
			} else if (mode === "preview") {
				for (const [i, phase] of [0, 0.11, 0.31, 0.49, 0.72].entries()) {
					await page.evaluate(
						([ordinal, phase]) => window.draw(ordinal, phase),
						[ordinal, phase],
					);
					await page.locator("canvas").screenshot({
						path: path.join(
							output,
							String(ordinal).padStart(3, "0") + "-" + i + ".png",
						),
					});
				}
			} else {
				const posterTemp = path.join(output, stem + ".tmp.png");
				await page.locator("canvas").screenshot({ path: posterTemp });
				const encoded = await page.evaluate(
					([ordinal, seconds]) => window.record(ordinal, seconds),
					[ordinal, seconds],
				);
				await fs.writeFile(video + ".tmp", Buffer.from(encoded, "base64"));
				await fs.rename(video + ".tmp", video);
				videoReplaced = true;
				await fs.rename(posterTemp, poster);
				videoReplaced = false;
			}
			console.log(ordinal, name, mode === "preview" ? "previewed" : "rendered");
		} catch (error) {
			failures.push({ ordinal, name, message: String(error) });
			if (mode === "thumbnail") {
				await fs.rm(thumbnail + ".tmp", { force: true });
			} else if (mode === "video") {
				if (videoReplaced) await fs.rm(video, { force: true });
				for (const temp of [
					video + ".tmp",
					path.join(output, stem + ".tmp.png"),
				])
					await fs.rm(temp, { force: true });
			}
			console.error(ordinal, name, String(error));
		}
	}
	if (failures.length) {
		console.error(JSON.stringify(failures, null, 2));
		process.exitCode = 1;
	}
} finally {
	await browser?.close();
	server.close();
}

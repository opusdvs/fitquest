import { chromium } from "../../apps/web/node_modules/@playwright/test/index.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { readCatalog } from "./catalog.mjs";

const [input, output] = process.argv.slice(2);
if (!input || !output)
	throw Error(
		"Usage: node review-thumbnails.mjs <thumbnail directory> <sheet directory>",
	);
const catalog = await readCatalog();
const escape = (text) =>
	text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({
	headless: true,
	chromiumSandbox: true,
	executablePath: chromium.executablePath(),
});
try {
	const page = await browser.newPage({
		viewport: { width: 1280, height: 1100 },
	});
	for (let offset = 0; offset < catalog.length; offset += 50) {
		const rows = catalog.slice(offset, offset + 50);
		const figures = await Promise.all(
			rows.map(async ({ id, ordinal, name }) => {
				const source =
					"data:image/png;base64," +
					(await fs.readFile(path.join(input, id + ".png"), "base64"));
				return `<figure><span class="light"><img src="${source}" alt=""></span><span class="dark"><img src="${source}" alt=""></span><figcaption>${ordinal} ${escape(name)}</figcaption></figure>`;
			}),
		);
		await page.setContent(`<!doctype html><meta charset="utf-8"><style>
			body{margin:8px;font:13px sans-serif;background:#fff}
			main{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}
			figure{display:flex;align-items:center;gap:6px;margin:0;min-height:60px}
			span{display:block;width:44px;height:44px;border-radius:8px;flex:none}
			.light{background:#E5F5EF}.dark{background:#263D35}
			img{display:block;width:44px;height:44px}
		</style><main>${figures.join("")}</main>`);
		await page.evaluate(async () => {
			for (const img of document.querySelectorAll(".light img")) {
				await img.decode();
				if (img.naturalWidth !== 128 || img.naturalHeight !== 128)
					throw Error("Invalid size");
				const canvas = document.createElement("canvas");
				canvas.width = canvas.height = 128;
				const ctx = canvas.getContext("2d");
				ctx.drawImage(img, 0, 0);
				const data = ctx.getImageData(0, 0, 128, 128).data;
				let opaque = 0;
				for (let y = 0; y < 128; y++)
					for (let x = 0; x < 128; x++) {
						const alpha = data[(y * 128 + x) * 4 + 3];
						if (alpha >= 250) opaque++;
						if ((x < 4 || x >= 124 || y < 4 || y >= 124) && alpha !== 0)
							throw Error(
								"Clipped or opaque border: " +
									img.closest("figure").textContent,
							);
					}
				if (opaque < 250)
					throw Error(
						"Empty or illegible thumbnail: " +
							img.closest("figure").textContent,
					);
			}
		});
		await page
			.locator("main")
			.screenshot({
				path: path.join(
					output,
					`sheet-${offset + 1}-${offset + rows.length}.png`,
				),
			});
	}
	console.log(`Decoded and inspected margins of ${catalog.length} thumbnails`);
} finally {
	await browser.close();
}

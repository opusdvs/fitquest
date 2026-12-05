import { chromium } from "../../apps/web/node_modules/@playwright/test/index.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { readCatalog, selectOrdinals } from "./catalog.mjs";

const input = process.argv[2],
	output = process.argv[3];
if (!input || !output)
	throw Error(
		"Usage: node review.mjs <preview directory> <sheet directory> [ordinals]",
	);
const selection = selectOrdinals(process.argv[4] ?? "all");
const rows = (await readCatalog()).filter((item) =>
	selection.has(item.ordinal),
);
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
		viewport: { width: 1600, height: 1260 },
		deviceScaleFactor: 1,
	});
	for (let offset = 0; offset < rows.length; offset += 10) {
		const group = rows.slice(offset, offset + 10);
		const figures = [];
		for (const item of group) {
			const number = String(item.ordinal).padStart(3, "0");
			const pictures = [];
			for (const i of [0, 1, 2, 3, 4]) {
				try {
					const png = await fs.readFile(
						path.join(input, number + "-" + i + ".png"),
						"base64",
					);
					pictures.push('<img src="data:image/png;base64,' + png + '" alt="">');
				} catch (error) {
					throw Error("Missing preview " + number + "-" + i, { cause: error });
				}
			}
			figures.push(
				"<figure><figcaption>" +
					number +
					" " +
					escape(item.name) +
					"</figcaption><div>" +
					pictures.join("") +
					"</div></figure>",
			);
		}
		await page.setContent(
			'<!doctype html><meta charset="utf-8"><style>body{margin:8px;background:#f2f4f3;font:16px sans-serif}.grid{display:grid;grid-template-columns:1fr;gap:8px}figure{margin:0;padding:6px;background:white;border:1px solid #c9d0cc}figcaption{font-weight:600;height:32px}figure div{display:grid;grid-template-columns:repeat(5,1fr);gap:4px}img{display:block;width:100%;aspect-ratio:16/9}span{display:grid;place-items:center;background:#f1d8d8}</style><div class="grid">' +
				figures.join("") +
				"</div>",
		);
		await page.locator(".grid").screenshot({
			path: path.join(
				output,
				"sheet-" +
					String(group[0].ordinal).padStart(3, "0") +
					"-" +
					String(group.at(-1).ordinal).padStart(3, "0") +
					".png",
			),
		});
	}
} finally {
	await browser.close();
}

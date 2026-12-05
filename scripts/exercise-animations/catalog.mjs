import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";

const catalogMigration = fileURLToPath(
	new URL(
		"../../apps/api/db/migrations/00006_exercise_catalog.sql",
		import.meta.url,
	),
);
const pilotStems = new Map([
	["50fcfdbe-c90f-5eef-bc04-cc794b1f0330", "dumbbell-bench-press"],
	["df69b983-cd11-571d-9db9-c627ead75623", "bodyweight-squat"],
	["dc3feff0-3e6c-57e8-9d4f-0a84b3e312c9", "treadmill-running"],
]);

// The applied catalog migration is the fixed source for stable UUIDs and the
// authoring ordinals. The rendered filenames use UUIDs, not display names.
export async function readCatalog() {
	const seed = await fs.readFile(catalogMigration, "utf8");
	const rows = [
		...seed.matchAll(
			/\('([a-f0-9-]{36})', '([a-f0-9-]{36})',\s*'([^']+)', '(strength|cardio)'/g,
		),
	];
	const exercises = rows.map((match, index) => ({
		ordinal: index + 1,
		id: match[1],
		name: match[3],
		type: match[4],
		stem: pilotStems.get(match[1]) ?? match[1],
		pilot: pilotStems.has(match[1]),
	}));
	if (
		exercises.length !== 300 ||
		new Set(exercises.map((item) => item.id)).size !== 300
	) {
		throw Error("Expected 300 unique initial catalog records");
	}
	return exercises;
}
export function selectOrdinals(spec) {
	if (!spec || spec === "all")
		return new Set(Array.from({ length: 300 }, (_, i) => i + 1));
	const selected = new Set();
	for (const part of spec.split(",")) {
		const match = /^(\d+)(?:-(\d+))?$/.exec(part);
		if (!match) throw Error("Invalid exercise selection: " + part);
		const first = Number(match[1]),
			last = Number(match[2] ?? match[1]);
		if (first < 1 || last > 300 || first > last)
			throw Error("Invalid exercise range: " + part);
		for (let i = first; i <= last; i++) selected.add(i);
	}
	return selected;
}

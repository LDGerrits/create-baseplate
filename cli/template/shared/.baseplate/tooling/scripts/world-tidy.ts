// Tidies the JSON that syncback writes in world/, so a value set in Studio shows in a diff as it was
// typed. Rojo writes each 32-bit float as the 64-bit number nearest it (0.6 as 0.6000000238418579):
// this writes the shortest number that reads back as the same float. Rojo's ignoreProperties rule
// leaves a service's own properties alone (SerializedOverrides came back in every project file):
// this drops them there too. Studio saves Lighting's time as TimeOfDay, and syncback can keep a stale
// ClockTime beside it: this keeps the time as ClockTime, from TimeOfDay when they differ. JSON has no
// infinity, so Rojo writes math.huge as null and then can't read the file: this drops that value, and
// .baseplate/tooling/scripts/world-session.ts names it as lost. forge runs it
// after each syncback (rbx-forge.config.ts), and .baseplate/tooling/scripts/world-merge.ts on Studio's side of a merge.
import fs from "node:fs";
import path from "node:path";
import { worldDirs } from "../lib/rojo-project.ts";

/** The shortest number that is the same 32-bit float as `value`, or `value` when it isn't one. */
export function shortFloat(value: number): number {
	if (!Number.isFinite(value) || Number.isInteger(value) || Math.fround(value) !== value) return value;
	for (let digits = 1; digits <= 9; digits++) {
		const short = Number(value.toPrecision(digits));
		if (Math.fround(short) === value) return short;
	}
	return value;
}

const PROPERTY_KEYS = new Set(["$properties", "properties"]);
const ATTRIBUTE_KEYS = new Set(["$attributes", "attributes"]);

const holdsNull = (value: unknown): boolean =>
	value === null || (typeof value === "object" && Object.values(value).some(holdsNull));

/** What Studio's own save writes for data it hasn't made yet, such as Workspace's SlimNormalizationData. */
const isEmptyShared = (value: unknown): boolean =>
	typeof value === "object" && value !== null && "SharedString" in value && value.SharedString === "";

function hours(timeOfDay: unknown): number | undefined {
	if (typeof timeOfDay !== "string") return undefined;
	const match = /^(-?\d+):(\d+):(\d+)$/.exec(timeOfDay);
	if (match === null) return undefined;
	const [h, m, s] = match.slice(1).map(Number) as [number, number, number];
	return Number((h + m / 60 + s / 3600).toFixed(6));
}

export function tidyJson(value: unknown, ignored: ReadonlySet<string>): unknown {
	if (typeof value === "number") return shortFloat(value);
	if (Array.isArray(value)) return value.map((item) => tidyJson(item, ignored));
	if (typeof value !== "object" || value === null) return value;
	const result: Record<string, unknown> = {};
	for (const [key, child] of Object.entries(value)) {
		if (PROPERTY_KEYS.has(key) && typeof child === "object" && child !== null && !Array.isArray(child)) {
			const properties = child as Record<string, unknown>;
			const kept: Record<string, unknown> = {};
			for (const [name, property] of Object.entries(properties)) {
				if (ignored.has(name) || holdsNull(property) || isEmptyShared(property)) continue;
				if (name === "TimeOfDay" && "ClockTime" in properties) {
					const time = hours(property);
					const clock = properties.ClockTime;
					if (time !== undefined && typeof clock === "number" && Math.abs(time - clock) > 1 / 7200)
						kept.ClockTime = time;
					continue;
				}
				if (name === "ClockTime" && "ClockTime" in kept) continue;
				kept[name] = tidyJson(property, ignored);
			}
			result[key] = kept;
		} else if (ATTRIBUTE_KEYS.has(key) && typeof child === "object" && child !== null && !Array.isArray(child)) {
			const kept = Object.entries(child).filter(([, attribute]) => !holdsNull(attribute));
			result[key] = tidyJson(Object.fromEntries(kept), ignored);
		} else {
			result[key] = tidyJson(child, ignored);
		}
	}
	return result;
}

function ignoredIn(world: string): Set<string> {
	try {
		const project = JSON.parse(fs.readFileSync(path.join(world, "default.project.json"), "utf8")) as {
			syncbackRules?: { ignoreProperties?: Record<string, string[]> };
		};
		return new Set(project.syncbackRules?.ignoreProperties?.Instance ?? []);
	} catch {
		return new Set();
	}
}

export function tidyWorld(world: string, ignored: ReadonlySet<string> = ignoredIn(world)) {
	const walk = (folder: string) => {
		if (!fs.existsSync(folder)) return;
		for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
			const file = path.join(folder, entry.name);
			if (entry.isDirectory()) {
				walk(file);
				continue;
			}
			if (!entry.name.endsWith(".json")) continue;
			const text = fs.readFileSync(file, "utf8");
			let parsed: unknown;
			try {
				parsed = JSON.parse(text);
			} catch {
				continue;
			}
			const tidy = tidyJson(parsed, ignored);
			if (JSON.stringify(tidy) !== JSON.stringify(parsed))
				fs.writeFileSync(file, `${JSON.stringify(tidy, null, "\t")}\n`);
		}
	};
	walk(world);
}

if (import.meta.main) {
	const dirs = worldDirs();
	const ignored = new Set(dirs.flatMap((dir) => [...ignoredIn(dir)]));
	for (const dir of dirs) tidyWorld(dir, ignored);
}

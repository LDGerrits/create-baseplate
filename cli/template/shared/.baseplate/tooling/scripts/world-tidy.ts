// Tidies the JSON that syncback writes in world/, so a value set in Studio shows in a diff as it was
// typed. Rojo writes each 32-bit float as the 64-bit number nearest it (0.6 as 0.6000000238418579):
// this writes the shortest number that reads back as the same float. Rojo's ignoreProperties rule
// leaves a service's own properties alone (SerializedOverrides came back in every project file):
// this drops them there too. Studio saves Lighting's time as TimeOfDay, and syncback can keep a stale
// ClockTime beside it: this keeps the time as ClockTime, from TimeOfDay when they differ. JSON has no
// infinity, so Rojo writes math.huge as null and then can't read the file: this drops that value, and
// .baseplate/tooling/scripts/world-session.ts names it as lost. A file that Studio left alone keeps the
// notation it had, such as `{ "Tags": ["Coin"] }` for `["Coin"]`, so it shows no change. forge runs it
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

/** Rojo's names for types it also reads without one. Not Color3uint8, whose numbers mean another colour without it. */
const TYPED = new Set(
	"Bool String Int32 Int64 Float32 Float64 Enum Vector2 Vector3 Color3 CFrame OptionalCFrame Tags".split(" "),
);

const isNoProperties = (key: string, child: unknown) =>
	(PROPERTY_KEYS.has(key) || ATTRIBUTE_KEYS.has(key)) && JSON.stringify(child) === "{}";

/**
 * The value in one notation: unnamed types, a CFrame's twelve numbers, 32-bit fractions, sorted keys, and no
 * `properties` when there are none.
 */
function plain(value: unknown): unknown {
	if (typeof value === "number") return Number.isInteger(value) ? value : Math.fround(value);
	if (Array.isArray(value)) return value.map(plain);
	if (typeof value !== "object" || value === null) return value;
	const entries = Object.entries(value);
	const [[type = "", inner] = []] = entries;
	if (entries.length === 1 && TYPED.has(type)) return plain(inner);
	if (entries.length === 2 && "position" in value && "orientation" in value)
		return plain([value.position, value.orientation].flat(2));
	return Object.fromEntries(
		entries
			.filter(([key, child]) => !isNoProperties(key, child))
			.sort(([a], [b]) => (a < b ? -1 : 1))
			// An attribute has no other type than the one it names.
			.map(([key, child]) => [key, /^\$?attributes$/i.test(key) ? child : plain(child)]),
	);
}

const sameValues = (one: unknown, other: unknown) => JSON.stringify(plain(one)) === JSON.stringify(plain(other));

const BEFORE = ".forge/world-before.json";

/** Keeps the text of world/'s JSON files before a syncback, for `tidyWorld` to leave those with the same values be. */
export function keepNotation(dirs: string[]) {
	const texts = dirs.flatMap((dir) =>
		fs
			.readdirSync(dir, { recursive: true, encoding: "utf8" })
			.filter((file) => file.endsWith(".json"))
			.map((file) => path.join(dir, file))
			.map((file) => [file, fs.readFileSync(file, "utf8")]),
	);
	fs.mkdirSync(path.dirname(BEFORE), { recursive: true });
	fs.writeFileSync(BEFORE, JSON.stringify(Object.fromEntries(texts)));
}

function takeNotation(): Record<string, string> {
	try {
		return JSON.parse(fs.readFileSync(BEFORE, "utf8")) as Record<string, string>;
	} catch {
		return {};
	} finally {
		fs.rmSync(BEFORE, { force: true });
	}
}

function parsedJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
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

export function tidyWorld(
	world: string,
	ignored: ReadonlySet<string> = ignoredIn(world),
	before: Record<string, string> = {},
) {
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
			const parsed = parsedJson(text);
			if (parsed === undefined) continue;
			const tidy = tidyJson(parsed, ignored);
			const had = before[file];
			if (had !== undefined && sameValues(tidyJson(parsedJson(had), ignored), tidy)) {
				if (had !== text) fs.writeFileSync(file, had);
			} else if (JSON.stringify(tidy) !== JSON.stringify(parsed))
				fs.writeFileSync(file, `${JSON.stringify(tidy, null, "\t")}\n`);
		}
	};
	walk(world);
}

if (import.meta.main) {
	const dirs = worldDirs();
	const ignored = new Set(dirs.flatMap((dir) => [...ignoredIn(dir)]));
	const before = takeNotation();
	for (const dir of dirs) tidyWorld(dir, ignored, before);
}

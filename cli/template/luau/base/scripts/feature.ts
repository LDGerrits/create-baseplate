import fs from "node:fs";
import path from "node:path";

const ENTRIES = { server: "app/server/Main.server.luau", client: "app/client/Start.luau" };

const FEATURES_LOCAL =
	"-- Client code is cloned into each player at runtime, so it reaches other client code from `script`.\nlocal features = script.Parent.Parent.features";

const pascal = (name: string) => name.replace(/^./, (letter) => letter.toUpperCase());
const folderOf = (name: string) => name.toLowerCase();

export type FeatureOptions = { system?: boolean; server?: boolean };

/** A feature's modules, empty: a service, and a controller unless it has no client side. */
export function featureFiles(name: string, server = false): Record<string, string> {
	const Name = pascal(name);
	const module = (kind: string, entry: string) => `local ${Name}${kind} = {}

-- ${entry} calls this once, after every ${kind.toLowerCase()} has loaded.
function ${Name}${kind}.start() end

return ${Name}${kind}
`;
	return {
		[`server/${Name}Service.luau`]: module("Service", "Main.server.luau"),
		...(server ? {} : { [`client/${Name}Controller.luau`]: module("Controller", "Start.luau") }),
	};
}

export function addEntry(source: string, line: string, list: RegExp, declaration: RegExp, prelude: string): string {
	if (source.includes(line.trim())) return source;
	const lines = source.split("\n");
	const last = lines.findLastIndex((text) => list.test(text));
	if (last !== -1) {
		lines.splice(last + 1, 0, line);
		const declared = lines.findIndex((text) => declaration.test(text));
		if (prelude !== "" && !source.includes(prelude) && declared !== -1) lines.splice(declared, 0, prelude, "");
		return lines.join("\n");
	}
	const empty = lines.findIndex((text) => declaration.test(text) && text.endsWith("= {}"));
	if (empty === -1) throw new Error(`No list of requires like ${list} to add ${line.trim()} to.`);
	const open = (lines[empty] ?? "").slice(0, -1);
	const needsPrelude = !source.includes(prelude);
	lines.splice(empty, 1, ...(needsPrelude ? [prelude, ""] : []), open, line, "}");
	return lines.join("\n");
}

export function createFeature(
	cwd: string,
	name: string,
	place?: string,
	{ system = false, server = false }: FeatureOptions = {},
): string[] {
	if (!/^[a-z][a-zA-Z0-9]*$/.test(name)) {
		throw new Error(`Name the feature in camelCase, such as "shop" or "dailyReward": not "${name}".`);
	}
	const Name = pascal(name);
	const folder = folderOf(name);
	const at = (...parts: string[]) => path.posix.join(...parts);
	const multi = fs.existsSync(path.join(cwd, "projects"));
	const places = multi
		? fs
				.readdirSync(path.join(cwd, "projects"))
				.filter((dir) => dir !== "common" && fs.existsSync(path.join(cwd, "projects", dir, "src")))
				.sort()
		: [];
	if (!multi && place !== undefined) throw new Error("This game has one place: run it without a place.");
	if (multi && place !== undefined && !places.includes(place)) {
		throw new Error(`No place "${place}". The places are: ${places.join(", ")}.`);
	}

	const layer = system ? "game" : "features";
	const featureRoot = at(
		place === undefined ? (multi ? at("projects", "common", "src") : "src") : at("projects", place, "src"),
		layer,
		folder,
	);
	if (fs.existsSync(path.join(cwd, featureRoot))) throw new Error(`${featureRoot} already exists.`);

	const written: string[] = [];
	for (const [file, text] of Object.entries(featureFiles(name, server))) {
		const target = at(featureRoot, file);
		fs.mkdirSync(path.dirname(path.join(cwd, target)), { recursive: true });
		fs.writeFileSync(path.join(cwd, target), text);
		written.push(target);
	}

	const entryRoots = multi ? (place === undefined ? places : [place]).map((p) => at("projects", p, "src")) : ["src"];
	for (const root of entryRoots) {
		const serverEntry = at(root, ENTRIES.server);
		fs.writeFileSync(
			path.join(cwd, serverEntry),
			addEntry(
				fs.readFileSync(path.join(cwd, serverEntry), "utf8"),
				`\trequire(ServerScriptService.${layer}.${folder}.${Name}Service),`,
				/^\trequire\(ServerScriptService\.(?:features|game|platform)\..*\),$/,
				/^local services\b/,
				'local ServerScriptService = game:GetService("ServerScriptService")',
			),
		);
		written.push(serverEntry);
		if (server) continue;
		const client = at(root, ENTRIES.client);
		fs.writeFileSync(
			path.join(cwd, client),
			addEntry(
				fs.readFileSync(path.join(cwd, client), "utf8"),
				`\trequire(${system ? "script.Parent.Parent.game" : "features"}.${folder}.${Name}Controller),`,
				/^\trequire\((?:features|game|platform|script\.Parent\.Parent\.(?:game|platform))\..*\),$/,
				/^local controllers\b/,
				system ? "" : FEATURES_LOCAL,
			),
		);
		written.push(client);
	}
	return written;
}

export const USAGE = "Usage: mise run feature <name> [<place>] [--system] [--server]";

export function parseArgs(args: string[]): { name?: string; place?: string; options: FeatureOptions } {
	const options: FeatureOptions = {};
	const positional: string[] = [];
	for (const arg of args) {
		if (arg === "--system") options.system = true;
		else if (arg === "--server") options.server = true;
		else if (arg.startsWith("-")) throw new Error(`Unknown option "${arg}". ${USAGE}`);
		else positional.push(arg);
	}
	if (positional.length > 2) throw new Error(`Too many arguments. ${USAGE}`);
	const [name, place] = positional;
	return { name, place: place === "" ? undefined : place, options };
}

if (import.meta.main) {
	try {
		const { name, place, options } = parseArgs(process.argv.slice(2));
		if (name === undefined || name === "") throw new Error(USAGE);
		for (const file of createFeature(process.cwd(), name, place, options)) console.log(file);
		console.log(
			"\nThe service and controller are listed in the entry scripts, so they start. Next: the feature's code (the add-feature skill). `mise run check` fails until the service has a spec beside it (the write-tests skill).",
		);
	} catch (error) {
		console.error(error instanceof Error ? error.message : error);
		process.exit(1);
	}
}

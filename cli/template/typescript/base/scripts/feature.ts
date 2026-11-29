import fs from "node:fs";
import path from "node:path";

const ENTRIES = { server: "app/server/main.server.ts", client: "app/client/main.client.ts" };

const pascal = (name: string) => name.replace(/(^|-)([a-z0-9])/g, (_, __, letter: string) => letter.toUpperCase());

export type FeatureOptions = { system?: boolean; server?: boolean };

/** A feature's modules, empty: a service, and a controller unless it has no client side. */
export function featureFiles(name: string, server = false): Record<string, string> {
	const Name = pascal(name);
	// Named imports in the order Biome sorts them.
	const module = (
		kind: "Service" | "Controller",
	) => `import { ${kind === "Controller" ? "Controller, type OnStart" : "type OnStart, Service"} } from "@flamework/core";

@${kind}()
export class ${Name}${kind} implements OnStart {
	onStart() {}
}
`;
	return {
		[`server/${name}-service.ts`]: module("Service"),
		...(server ? {} : { [`client/${name}-controller.ts`]: module("Controller") }),
	};
}

export function addImport(source: string, specifier: string): string {
	const line = `import "${specifier}";`;
	if (source.includes(line)) return source;
	const lines = source.split("\n");
	const last = lines.findLastIndex((text) => /^import "\.\.?\/[^"]*";$/.test(text));
	if (last !== -1) {
		lines.splice(last + 1, 0, line);
		return lines.join("\n");
	}
	const ignite = lines.findIndex((text) => text.startsWith("Flamework.ignite()"));
	if (ignite === -1) throw new Error("No `Flamework.ignite()` to start the feature before.");
	lines.splice(ignite, 0, line, "");
	return lines.join("\n");
}

export function createFeature(
	cwd: string,
	name: string,
	place?: string,
	{ system = false, server = false }: FeatureOptions = {},
): string[] {
	if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) {
		throw new Error(`Name the feature in kebab-case, such as "shop" or "daily-reward": not "${name}".`);
	}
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

	const sharedRoot = multi ? at("projects", "common", "src") : "src";
	const featureRoot = at(
		place === undefined ? sharedRoot : at("projects", place, "src"),
		system ? "game" : "features",
		name,
	);
	if (fs.existsSync(path.join(cwd, featureRoot))) throw new Error(`${featureRoot} already exists.`);

	const written: string[] = [];
	const files = featureFiles(name, server);
	for (const [file, text] of Object.entries(files)) {
		const target = at(featureRoot, file);
		fs.mkdirSync(path.dirname(path.join(cwd, target)), { recursive: true });
		fs.writeFileSync(path.join(cwd, target), text);
		written.push(target);
	}

	const entryRoots = multi ? (place === undefined ? places : [place]).map((p) => at("projects", p, "src")) : ["src"];
	for (const root of entryRoots) {
		const entries = [["server", ENTRIES.server, `${name}-service`]] as const;
		for (const [side, entry, file] of server
			? entries
			: [...entries, ["client", ENTRIES.client, `${name}-controller`] as const]) {
			const target = at(root, entry);
			const specifier = path.posix.relative(path.posix.dirname(target), at(featureRoot, side, file));
			fs.writeFileSync(path.join(cwd, target), addImport(fs.readFileSync(path.join(cwd, target), "utf8"), specifier));
			written.push(target);
		}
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
			"\nThe service and controller are imported in the entry scripts, so they start. Next: the feature's code (the add-feature skill). `mise run check` fails until the service has a spec beside it (the write-tests skill).",
		);
	} catch (error) {
		console.error(error instanceof Error ? error.message : error);
		process.exit(1);
	}
}

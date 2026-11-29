import fs from "node:fs";
import path from "node:path";

import { componentFiles, componentsChoice } from "./feature-component.ts";

const ENTRIES = { server: "app/server/Main.server.luau", client: "app/client/Start.luau" };

const FEATURES_LOCAL =
	"-- Client code is cloned into each player at runtime, so it reaches other client code from `script`.\nlocal features = script.Parent.Parent.features";

const pascal = (name: string) => name.replace(/^./, (letter) => letter.toUpperCase());
const folderOf = (name: string) => name.toLowerCase();

export type FeatureOptions = { system?: boolean; server?: boolean; component?: boolean };

function specFile(name: string): string {
	const Name = pascal(name);
	return `local ReplicatedStorage = game:GetService("ReplicatedStorage")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local beforeEach = JestGlobals.beforeEach
local describe = JestGlobals.describe
local expect = JestGlobals.expect
local it = JestGlobals.it
local jest = JestGlobals.jest

describe("${Name}Service", function()
	local ${Name}Service

	-- A fresh copy of the service for each test, so state doesn't carry over.
	beforeEach(function()
		jest.resetModules()
		${Name}Service = require(script.Parent.${Name}Service)
	end)

	it("starts a player at zero", function()
		expect(${Name}Service.getValue(1)).toBe(0)
	end)
end)
`;
}

export function serverOnlyFiles(name: string): Record<string, string> {
	const Name = pascal(name);
	return {
		[`server/${Name}Service.luau`]: `-- Owns ${name}'s state on the server.
local ${Name}Service = {}

local values: { [number]: number } = {}

function ${Name}Service.getValue(userId: number): number
	return values[userId] or 0
end

-- Main.server.luau calls this once, after every service has loaded.
function ${Name}Service.start()
	-- Connect to what ${name} reacts to here.
end

return ${Name}Service
`,
		[`server/${Name}Service.spec.luau`]: specFile(name),
	};
}

export function featureFiles(name: string, layer: "features" | "game" = "features"): Record<string, string> {
	const Name = pascal(name);
	const folder = folderOf(name);
	return {
		[`shared/${Name}Network.luau`]: `-- The ${name} feature's remotes, made with Remo. The type gives both sides each remote's arguments;
-- Remo runs the \`t\` validators on what arrives before any handler sees it, so every argument a
-- client sends gets one, and throttleMiddleware drops a player's floods.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Remo = require(ReplicatedStorage.Packages.Remo)
local t = require(ReplicatedStorage.Packages.t)

type Remotes = {
	${name}: {
		-- Client to server: the player asks for their value. Carries nothing.
		request: Remo.ClientToServer<()>,
		-- Server to client: the player's value.
		changed: Remo.ServerToClient<number>,
	},
}

-- The namespace keeps these names apart from other features': "${name}.request", "${name}.changed".
local remotes: Remotes = Remo.createRemotes({
	${name} = Remo.namespace({
		request = Remo.remote().middleware(Remo.throttleMiddleware(0.1)),
		changed = Remo.remote(t.number),
	}),
})

return remotes.${name}
`,
		[`server/${Name}Service.luau`]: `-- Owns every player's ${name} state. Clients ask; this service decides.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local ${Name}Network = require(ReplicatedStorage.Shared.${layer}.${folder}.${Name}Network)

local ${Name}Service = {}

local values: { [number]: number } = {}

function ${Name}Service.getValue(userId: number): number
	return values[userId] or 0
end

-- Main.server.luau calls this once, after every service has loaded.
function ${Name}Service.start()
	-- The remote's throttle drops floods; the service still checks each request.
	${Name}Network.request:connect(function(player: Player)
		${Name}Network.changed:fire(player, ${Name}Service.getValue(player.UserId))
	end)
end

return ${Name}Service
`,
		[`server/${Name}Service.spec.luau`]: specFile(name),
		[`client/${Name}Controller.luau`]: `-- Asks the server for the ${name} state, and keeps its latest answer for the UI.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local ${Name}Network = require(ReplicatedStorage.Shared.${layer}.${folder}.${Name}Network)

local ${Name}Controller = {}

local value = 0

-- Start.luau calls this once, after every controller has loaded.
function ${Name}Controller.start()
	${Name}Network.changed:connect(function(newValue)
		value = newValue
	end)
	${Name}Network.request:fire()
end

function ${Name}Controller.getValue(): number
	return value
end

return ${Name}Controller
`,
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

export function e2eFile(name: string): string {
	return `-- End-to-end: the ${name} feature's requests through the real server and remotes, the way a
-- player's client sends them. Test each request a client sends here; \`scripts/test.ts\` runs every
-- file in this folder.

-- A harness replaces the place's own boot, so start the server's entry script ourselves.
local function bootServer()
	local main = game:GetService("ServerScriptService").app.Main
	local run = assert(loadstring(main.Source, "=" .. main:GetFullName()))
	setfenv(run, setmetatable({ script = main }, { __index = getfenv(0) }))
	task.spawn(run)
end

-- Wait for a condition rather than a fixed time: fixed waits make tests slow and flaky.
local function waitFor<T>(what: string, check: () -> T?, seconds: number?): T
	local deadline = os.clock() + (seconds or 5)
	while os.clock() < deadline do
		local value = check()
		if value then
			return value
		end
		task.wait()
	end
	error(\`timed out waiting for {what}\`)
end

-- The server creates the remotes as its services load; Remo names each after its namespace.
local function remote(name: string): RemoteEvent
	return waitFor(\`the ${name}.{name} remote\`, function()
		for _, descendant in game:GetService("ReplicatedStorage"):GetDescendants() do
			if descendant.Name == \`${name}.{name}\` and descendant:IsA("RemoteEvent") then
				return descendant
			end
		end
		return nil
	end)
end

return {
	Server = function()
		bootServer()
	end,

	Client = function()
		local values = {}
		remote("changed").OnClientEvent:Connect(function(value)
			table.insert(values, value)
		end)
		remote("request"):FireServer()
		waitFor("the server's answer", function()
			return #values >= 1
		end)
		assert(values[1] == 0, \`expected 0, got {values[1]}\`)
		print("@done")
	end,
}
`;
}

export function createFeature(
	cwd: string,
	name: string,
	place?: string,
	{ system = false, server = false, component = false }: FeatureOptions = {},
): string[] {
	if (!/^[a-z][a-zA-Z0-9]*$/.test(name)) {
		throw new Error(`Name the feature in camelCase, such as "shop" or "dailyReward": not "${name}".`);
	}
	const serverOnly = server || component;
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
	for (const [file, text] of Object.entries(
		component
			? componentFiles(name, componentsChoice(cwd))
			: serverOnly
				? serverOnlyFiles(name)
				: featureFiles(name, layer),
	)) {
		const target = at(featureRoot, file);
		fs.mkdirSync(path.dirname(path.join(cwd, target)), { recursive: true });
		fs.writeFileSync(path.join(cwd, target), text);
		written.push(target);
	}

	const testPlace = place ?? (places.includes("game") ? "game" : places[0]);
	const e2e = at(
		multi && testPlace !== undefined ? at("projects", testPlace, "tests") : "tests",
		"e2e",
		`${folder}.luau`,
	);
	if (!serverOnly && !fs.existsSync(path.join(cwd, e2e))) {
		fs.mkdirSync(path.dirname(path.join(cwd, e2e)), { recursive: true });
		fs.writeFileSync(path.join(cwd, e2e), e2eFile(name));
		written.push(e2e);
	}

	const entryRoots = multi ? (place === undefined ? places : [place]).map((p) => at("projects", p, "src")) : ["src"];
	for (const root of entryRoots) {
		const server = at(root, ENTRIES.server);
		fs.writeFileSync(
			path.join(cwd, server),
			addEntry(
				fs.readFileSync(path.join(cwd, server), "utf8"),
				`\trequire(ServerScriptService.${layer}.${folder}.${Name}Service),`,
				/^\trequire\(ServerScriptService\.(?:features|game|platform)\..*\),$/,
				/^local services\b/,
				'local ServerScriptService = game:GetService("ServerScriptService")',
			),
		);
		written.push(server);
		if (serverOnly) continue;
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

export const USAGE = "Usage: mise run feature <name> [<place>] [--system] [--server] [--component]";

export function parseArgs(args: string[]): { name?: string; place?: string; options: FeatureOptions } {
	const options: FeatureOptions = {};
	const positional: string[] = [];
	for (const arg of args) {
		if (arg === "--system") options.system = true;
		else if (arg === "--server") options.server = true;
		else if (arg === "--component") options.component = true;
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
			options.component
				? `\nRun \`mise run check\`. Next: your rule in place of the placeholder, which kills whoever touches the part (a kill brick), and its spec. The world needs a part tagged "${pascal(name)}" (in Studio, for a game whose world is kept there); test the touch itself in an engine spec.`
				: options.server
					? "\nRun `mise run check`. Next: the rules in the service and its tests."
					: "\nRun `mise run check`. Next: the rules in the service, its tests, and a component with a story.",
		);
	} catch (error) {
		console.error(error instanceof Error ? error.message : error);
		process.exit(1);
	}
}

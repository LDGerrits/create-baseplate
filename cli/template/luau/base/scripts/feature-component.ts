import fs from "node:fs";
import path from "node:path";

export type Components = "observers" | "jecs" | "none";

const pascal = (name: string) => name.replace(/^./, (letter) => letter.toUpperCase());

/** The game's components choice, from `baseplate.addOns.components` in its package.json. */
export function componentsChoice(cwd: string): Components {
	try {
		const pkg = JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8")) as {
			baseplate?: { addOns?: { components?: string } };
		};
		const choice = pkg.baseplate?.addOns?.components;
		return choice === "observers" || choice === "jecs" ? choice : "none";
	} catch {
		return "none";
	}
}

const victimRule = (
	Subject: string,
	name: string,
) => `-- Who ${name} hurts: the humanoid of the character that touched it, if any. A spec calls this with a part of its own.
function ${Subject}.victimOf(hit: BasePart): Humanoid?
	return if hit.Parent then hit.Parent:FindFirstChildOfClass("Humanoid") else nil
end
`;

const touchRule = (
	Subject: string,
) => `-- What ${Subject} does to whoever touches it: replace it with yours. ree doesn't emulate a humanoid's
-- Health (it reaches Died and HealthChanged), so test this in a .engine.spec.
function ${Subject}.touch(hit: BasePart)
	local humanoid = ${Subject}.victimOf(hit)
	if humanoid ~= nil then
		humanoid.Health = 0
	end
end
`;

const character = `local function character(): (Humanoid, BasePart)
	local model = Instance.new("Model")
	local humanoid = Instance.new("Humanoid")
	humanoid.Parent = model
	local body = Instance.new("Part")
	body.Parent = model
	return humanoid, body
end
`;

const victimSpec = (Subject: string) => `	it("finds the humanoid of the character that touched it", function()
		local humanoid, body = character()

		expect(${Subject}.victimOf(body)).toBe(humanoid)
	end)

	it("finds nothing for a part that is no character's", function()
		expect(${Subject}.victimOf(Instance.new("Part"))).toBeNil()
	end)
`;

function touchSpec(Name: string): string {
	return `local ReplicatedStorage = game:GetService("ReplicatedStorage")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local ${Name}Service = require(script.Parent.${Name}Service)
local describe = JestGlobals.describe
local expect = JestGlobals.expect
local it = JestGlobals.it

${character}
describe("${Name}Service", function()
${victimSpec(`${Name}Service`)}end)
`;
}

const tagLifecycle = (
	Name: string,
	extra: string,
) => `-- Main.server.luau calls this once, after every service has loaded.
function ${Name}Service.start()
	for _, instance in CollectionService:GetTagged("${Name}") do
		add(instance)
	end
	CollectionService:GetInstanceAddedSignal("${Name}"):Connect(add)
	CollectionService:GetInstanceRemovedSignal("${Name}"):Connect(remove)${extra}
end
`;

/** What a Janitor per tagged part holds for the none and jecs shapes: the part's Touched connection. */
const janitorAdd = (handler: string) => `	local janitor = Janitor.new()
	janitor:Add(
		instance.Touched:Connect(function(hit)
			${handler}
		end),
		"Disconnect"
	)
	janitors[instance] = janitor`;

const janitorRemove = `	local janitor = janitors[instance]
	if janitor ~= nil then
		janitor:Destroy()
		janitors[instance] = nil
	end`;

export function componentFiles(name: string, choice: Components): Record<string, string> {
	const Name = pascal(name);
	const service = `server/${Name}Service.luau`;
	const services = 'local ReplicatedStorage = game:GetService("ReplicatedStorage")';
	if (choice === "observers") {
		return {
			[service]: `${services}

local Observers = require(ReplicatedStorage.Packages.Observers)

local ${Name}Service = {}

${victimRule(`${Name}Service`, name)}
${touchRule(`${Name}Service`)}
-- Main.server.luau calls this once, after every service has loaded.
function ${Name}Service.start()
	local inWorkspace: { Instance } = { workspace }
	Observers.observeTag("${Name}", function(instance: Instance): (() -> ())?
		if not instance:IsA("BasePart") then
			return nil
		end
		local connection = instance.Touched:Connect(function(hit)
			${Name}Service.touch(hit)
		end)
		return function()
			connection:Disconnect()
		end
	end, inWorkspace)
end

return ${Name}Service
`,
			[`server/${Name}Service.spec.luau`]: touchSpec(Name),
		};
	}
	if (choice === "jecs") {
		return {
			[`server/${Name}System.luau`]: `${services}

local Jecs = require(ReplicatedStorage.Packages.Jecs)

local ${Name}System = {}

${Name}System.Part = Jecs.component() :: Jecs.Entity<BasePart>
-- Set on a ${name} part's entity when something touches it, to what touched it.
${Name}System.Touched = Jecs.component() :: Jecs.Entity<BasePart>

${victimRule(`${Name}System`, name)}
-- Takes what touched each ${name} part since the last run, and returns the humanoids to hurt.
function ${Name}System.run(world: Jecs.World): { Humanoid }
	local touches = {}
	for entity, _, hit in world:query(${Name}System.Part, ${Name}System.Touched) do
		table.insert(touches, { entity = entity, hit = hit })
	end
	local victims = {}
	for _, touch in touches do
		local victim = ${Name}System.victimOf(touch.hit)
		if victim ~= nil then
			table.insert(victims, victim)
		end
		world:remove(touch.entity, ${Name}System.Touched)
	end
	return victims
end

return ${Name}System
`,
			[`server/${Name}System.spec.luau`]: `${services}

local Jecs = require(ReplicatedStorage.Packages.Jecs)
local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local ${Name}System = require(script.Parent.${Name}System)
local describe = JestGlobals.describe
local expect = JestGlobals.expect
local it = JestGlobals.it

${character}
describe("${Name}System", function()
	it("returns the humanoid of a character that touched a ${name} part, once", function()
		local world = Jecs.world()
		local humanoid, body = character()
		local entity = world:entity()
		world:set(entity, ${Name}System.Part, Instance.new("Part"))
		world:set(entity, ${Name}System.Touched, body)

		expect(${Name}System.run(world)).toEqual({ humanoid })
		expect(${Name}System.run(world)).toEqual({})
		expect(world:has(entity, ${Name}System.Touched)).toBe(false)
	end)

${victimSpec(`${Name}System`)}end)
`,
			[service]: `-- no-spec: it only feeds tagged parts to the ${name} system, whose spec covers it
local CollectionService = game:GetService("CollectionService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local Jecs = require(ReplicatedStorage.Packages.Jecs)
local Janitor = require(ReplicatedStorage.Packages.Janitor)
local ${Name}System = require(script.Parent.${Name}System)

local ${Name}Service = {}

local world = Jecs.world()
local entities: { [Instance]: Jecs.Entity<nil> } = {}
local janitors: { [Instance]: any } = {}

local function add(instance: Instance)
	if not instance:IsA("BasePart") then
		return
	end
	local entity = world:entity()
	world:set(entity, ${Name}System.Part, instance)
	entities[instance] = entity
${janitorAdd(`world:set(entity, ${Name}System.Touched, hit)`)}
end

local function remove(instance: Instance)
${janitorRemove}
	local entity = entities[instance]
	if entity ~= nil then
		world:delete(entity)
		entities[instance] = nil
	end
end

${tagLifecycle(
	Name,
	`
	RunService.Heartbeat:Connect(function()
		for _, humanoid in ${Name}System.run(world) do
			humanoid.Health = 0
		end
	end)`,
)}
return ${Name}Service
`,
		};
	}
	return {
		[service]: `local CollectionService = game:GetService("CollectionService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Janitor = require(ReplicatedStorage.Packages.Janitor)

local ${Name}Service = {}

local janitors: { [Instance]: any } = {}

${victimRule(`${Name}Service`, name)}
${touchRule(`${Name}Service`)}
local function add(instance: Instance)
	if not instance:IsA("BasePart") then
		return
	end
${janitorAdd(`${Name}Service.touch(hit)`)}
end

local function remove(instance: Instance)
${janitorRemove}
end

${tagLifecycle(Name, "")}
return ${Name}Service
`,
		[`server/${Name}Service.spec.luau`]: touchSpec(Name),
	};
}

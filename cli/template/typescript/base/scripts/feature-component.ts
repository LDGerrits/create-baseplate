import fs from "node:fs";
import path from "node:path";

export type Components = "flamework" | "jecs" | "none";

const pascal = (name: string) => name.replace(/(^|-)([a-z0-9])/g, (_, __, letter: string) => letter.toUpperCase());

/** The game's components choice, from `baseplate.addOns.components` in its package.json. */
export function componentsChoice(cwd: string): Components {
	try {
		const pkg = JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8")) as {
			baseplate?: { addOns?: { components?: string } };
		};
		const choice = pkg.baseplate?.addOns?.components;
		return choice === "flamework" || choice === "jecs" ? choice : "none";
	} catch {
		return "none";
	}
}

const victimOf = (name: string, indent = "", keyword = "export function ") =>
	`${indent}/** Who ${name} hurts: the humanoid of the character that touched it, if any. A spec calls this with a part of its own. */
${indent}${keyword}victimOf(hit: BasePart): Humanoid | undefined {
${indent}	return hit.Parent?.FindFirstChildOfClass("Humanoid");
${indent}}
`;

const character = `function character() {
	const model = new Instance("Model");
	const humanoid = new Instance("Humanoid", model);
	const body = new Instance("Part", model);
	return { humanoid, body };
}
`;

const victimSpec = (call: string) => `	it("finds the humanoid of the character that touched it", () => {
		const { humanoid, body } = character();

		expect(${call}(body)).toBe(humanoid);
	});

	it("finds nothing for a part that is no character's", () => {
		expect(${call}(new Instance("Part"))).toBeUndefined();
	});
`;

export function componentFiles(name: string, choice: Components): Record<string, string> {
	const Name = pascal(name);
	const tag = Name;
	const camel = Name.replace(/^./, (letter) => letter.toLowerCase());
	if (choice === "flamework") {
		return {
			[`server/${name}-rule.ts`]: victimOf(name),
			[`server/${name}-rule.spec.ts`]: `import { describe, expect, it } from "@rbxts/jest-globals";
import { victimOf } from "./${name}-rule";

${character}
describe("${name} rule", () => {
${victimSpec("victimOf")}});
`,
			[`server/${name}-component.ts`]: `import { BaseComponent, Component } from "@flamework/components";
import type { OnStart } from "@flamework/core";
import { victimOf } from "./${name}-rule";

@Component({ tag: "${tag}" })
export class ${Name}Component extends BaseComponent<object, BasePart> implements OnStart {
	private connection?: RBXScriptConnection;

	onStart() {
		this.connection = this.instance.Touched.Connect((hit) => {
			const victim = victimOf(hit);
			if (victim !== undefined) victim.Health = 0;
		});
	}

	override destroy() {
		this.connection?.Disconnect();
		super.destroy();
	}
}
`,
		};
	}
	if (choice === "jecs") {
		return {
			[`server/${name}-system.ts`]: `import { component, type Entity, type World } from "@rbxts/jecs";

export const Part = component<BasePart>();
/** Set on a ${name} part's entity when something touches it, to what touched it. */
export const Touched = component<BasePart>();

${victimOf(name)}
/** Takes what touched each ${name} part since the last run, and returns the humanoids to hurt. */
export function ${camel}System(world: World): Humanoid[] {
	const touches = new Array<[Entity, BasePart]>();
	for (const [entity, , hit] of world.query(Part, Touched)) touches.push([entity, hit]);
	const victims = new Array<Humanoid>();
	for (const [entity, hit] of touches) {
		const victim = victimOf(hit);
		if (victim !== undefined) victims.push(victim);
		world.remove(entity, Touched);
	}
	return victims;
}
`,
			[`server/${name}-system.spec.ts`]: `import { world } from "@rbxts/jecs";
import { describe, expect, it } from "@rbxts/jest-globals";
import { ${camel}System, Part, Touched, victimOf } from "./${name}-system";

${character}
describe("${camel}System", () => {
	it("returns the humanoid of a character that touched a ${name} part, once", () => {
		const testWorld = world();
		const { humanoid, body } = character();
		const entity = testWorld.entity();
		testWorld.set(entity, Part, new Instance("Part"));
		testWorld.set(entity, Touched, body);

		expect(${camel}System(testWorld)).toEqual([humanoid]);
		expect(${camel}System(testWorld)).toEqual([]);
		expect(testWorld.has(entity, Touched)).toBe(false);
	});

${victimSpec("victimOf")}});
`,
			[`server/${name}-service.ts`]: `// no-spec: it only feeds tagged parts to the ${name} system, whose spec covers it
import { type OnStart, Service } from "@flamework/core";
import { Janitor } from "@rbxts/janitor";
import { type Entity, world } from "@rbxts/jecs";
import { CollectionService, RunService } from "@rbxts/services";
import { ${camel}System, Part, Touched } from "./${name}-system";

@Service()
export class ${Name}Service implements OnStart {
	private readonly world = world();
	private readonly entities = new Map<Instance, Entity>();
	private readonly janitors = new Map<Instance, Janitor>();

	onStart() {
		for (const instance of CollectionService.GetTagged("${tag}")) this.add(instance);
		CollectionService.GetInstanceAddedSignal("${tag}").Connect((instance) => {
			this.add(instance);
		});
		CollectionService.GetInstanceRemovedSignal("${tag}").Connect((instance) => {
			this.remove(instance);
		});
		RunService.Heartbeat.Connect(() => {
			for (const humanoid of ${camel}System(this.world)) humanoid.Health = 0;
		});
	}

	private add(instance: Instance) {
		if (!instance.IsA("BasePart")) return;
		const entity = this.world.entity();
		this.world.set(entity, Part, instance);
		this.entities.set(instance, entity);
		const janitor = new Janitor();
		janitor.Add(
			instance.Touched.Connect((hit) => {
				this.world.set(entity, Touched, hit);
			}),
		);
		this.janitors.set(instance, janitor);
	}

	private remove(instance: Instance) {
		this.janitors.get(instance)?.Destroy();
		this.janitors.delete(instance);
		const entity = this.entities.get(instance);
		if (entity !== undefined) this.world.delete(entity);
		this.entities.delete(instance);
	}
}
`,
		};
	}
	return {
		[`server/${name}-service.ts`]: `import { type OnStart, Service } from "@flamework/core";
import { Janitor } from "@rbxts/janitor";
import { CollectionService } from "@rbxts/services";

@Service()
export class ${Name}Service implements OnStart {
	private readonly janitors = new Map<Instance, Janitor>();

	onStart() {
		for (const instance of CollectionService.GetTagged("${tag}")) this.add(instance);
		CollectionService.GetInstanceAddedSignal("${tag}").Connect((instance) => {
			this.add(instance);
		});
		CollectionService.GetInstanceRemovedSignal("${tag}").Connect((instance) => {
			this.janitors.get(instance)?.Destroy();
			this.janitors.delete(instance);
		});
	}

${victimOf(name, "\t", "")}
	/** What ${name} does to whoever touches it: replace it with yours. ree doesn't emulate a humanoid's Health (it reaches Died and HealthChanged), so test this in a .engine.spec. */
	touch(hit: BasePart) {
		const victim = this.victimOf(hit);
		if (victim !== undefined) victim.Health = 0;
	}

	private add(instance: Instance) {
		if (!instance.IsA("BasePart")) return;
		const janitor = new Janitor();
		janitor.Add(
			instance.Touched.Connect((hit) => {
				this.touch(hit);
			}),
		);
		this.janitors.set(instance, janitor);
	}
}
`,
		[`server/${name}-service.spec.ts`]: `import { beforeEach, describe, expect, it } from "@rbxts/jest-globals";
import { ${Name}Service } from "./${name}-service";

${character}
describe("${Name}Service", () => {
	let service: ${Name}Service;

	beforeEach(() => {
		service = new ${Name}Service();
	});

${victimSpec("service.victimOf")}});
`,
	};
}

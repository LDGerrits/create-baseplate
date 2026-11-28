import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { addImport, createFeature, parseArgs } from "./feature.ts";

const SERVER = `import { Flamework } from "@flamework/core";

// Import each service here.

Flamework.ignite();
`;
const CLIENT = `import { Flamework } from "@flamework/core";

// Import each controller here.

Flamework.ignite();
`;

const temps: string[] = [];
after(() => {
	for (const dir of temps) fs.rmSync(dir, { recursive: true, force: true });
});

function game(files: Record<string, string>, limiter = true) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "feature-"));
	temps.push(dir);
	const multi = Object.keys(files).some((file) => file.startsWith("projects/"));
	const limiterFile = `${multi ? "projects/common/src" : "src"}/platform/network/server/rate-limit.ts`;
	for (const [file, text] of Object.entries(limiter ? { ...files, [limiterFile]: "" } : files)) {
		fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
		fs.writeFileSync(path.join(dir, file), text);
	}
	return dir;
}
const read = (dir: string, file: string) => fs.readFileSync(path.join(dir, file), "utf8");

test("adds the import before Flamework.ignite() when no feature is imported yet", () => {
	assert.match(addImport("Flamework.ignite();\n", "../x"), /^import "..\/x";\n\nFlamework\.ignite\(\);/);
	assert.match(
		addImport(SERVER, "../../features/shop/server/shop-service"),
		/\/\/ Import each service here\.\n\nimport "..\/..\/features\/shop\/server\/shop-service";\n\nFlamework\.ignite\(\);/,
	);
	assert.throws(() => addImport("nothing\n", "../x"), /Flamework\.ignite/);
});

test("adds an import after the last feature import, once", () => {
	const first = addImport(SERVER, "../../features/shop/server/shop-service");
	const once = addImport(first, "../../features/quest/server/quest-service");
	assert.match(once, /shop-service";\nimport "..\/..\/features\/quest\/server\/quest-service";\n\nFlamework/);
	assert.equal(addImport(once, "../../features/quest/server/quest-service"), once);
});

test("starts a feature in a single-place game and imports it in the entry scripts", () => {
	const dir = game({ "src/app/server/main.server.ts": SERVER, "src/app/client/main.client.ts": CLIENT });
	createFeature(dir, "daily-reward");
	for (const file of [
		"shared/daily-reward-network.ts",
		"server/daily-reward-service.ts",
		"server/daily-reward-service.spec.ts",
		"client/daily-reward-controller.ts",
	]) {
		assert.ok(fs.existsSync(path.join(dir, "src/features/daily-reward", file)), file);
	}
	assert.match(read(dir, "tests/e2e/daily-reward.luau"), /\/daily-reward-network@DailyRewardNetwork/);
	const service = read(dir, "src/features/daily-reward/server/daily-reward-service.ts");
	assert.match(service, /export class DailyRewardService/);
	assert.match(service, /createServer\(\{ middleware: \{ request: \[rateLimit\(0\.2\)\] \} \}\)/);
	assert.match(service, /from "\.\.\/\.\.\/\.\.\/platform\/network\/server\/rate-limit"/);
	assert.match(
		read(dir, "src/app/server/main.server.ts"),
		/import "\.\.\/\.\.\/features\/daily-reward\/server\/daily-reward-service";/,
	);
	assert.match(
		read(dir, "src/app/client/main.client.ts"),
		/import "\.\.\/\.\.\/features\/daily-reward\/client\/daily-reward-controller";/,
	);
});

test("puts a multi-place feature in the shared code and imports it in every place", () => {
	const dir = game({
		"projects/lobby/src/app/server/main.server.ts": SERVER,
		"projects/lobby/src/app/client/main.client.ts": CLIENT,
		"projects/game/src/app/server/main.server.ts": SERVER,
		"projects/game/src/app/client/main.client.ts": CLIENT,
	});
	createFeature(dir, "shop");
	assert.ok(fs.existsSync(path.join(dir, "projects/common/src/features/shop/server/shop-service.ts")));
	assert.ok(fs.existsSync(path.join(dir, "projects/game/tests/e2e/shop.luau")));
	for (const place of ["lobby", "game"]) {
		assert.match(
			read(dir, `projects/${place}/src/app/server/main.server.ts`),
			/import "\.\.\/\.\.\/\.\.\/\.\.\/common\/src\/features\/shop\/server\/shop-service";/,
		);
	}
});

test("keeps a --place feature to that place", () => {
	const dir = game({
		"projects/lobby/src/app/server/main.server.ts": SERVER,
		"projects/lobby/src/app/client/main.client.ts": CLIENT,
		"projects/game/src/app/server/main.server.ts": SERVER,
		"projects/game/src/app/client/main.client.ts": CLIENT,
	});
	createFeature(dir, "queue", "lobby");
	assert.ok(fs.existsSync(path.join(dir, "projects/lobby/src/features/queue/server/queue-service.ts")));
	assert.match(
		read(dir, "projects/lobby/src/features/queue/server/queue-service.ts"),
		/from "\.\.\/\.\.\/\.\.\/\.\.\/\.\.\/common\/src\/platform\/network\/server\/rate-limit"/,
	);
	assert.match(read(dir, "projects/lobby/src/app/server/main.server.ts"), /features\/queue\/server\/queue-service/);
	assert.doesNotMatch(read(dir, "projects/game/src/app/server/main.server.ts"), /queue/);
});

test("refuses a feature when the game has no rate limiter for its event", () => {
	const dir = game({ "src/app/server/main.server.ts": SERVER, "src/app/client/main.client.ts": CLIENT }, false);
	assert.throws(() => createFeature(dir, "shop"), /rate-limit\.ts, which this game doesn't have/);
});

test("refuses a bad name, a place that isn't there and a feature that exists", () => {
	const dir = game({ "src/app/server/main.server.ts": SERVER, "src/app/client/main.client.ts": CLIENT });
	assert.throws(() => createFeature(dir, "Shop"), /kebab-case/);
	assert.throws(() => createFeature(dir, "shop", "lobby"), /one place/);
	createFeature(dir, "shop");
	assert.throws(() => createFeature(dir, "shop"), /already exists/);
});

test("makes a system in game/, with the rate limiter reached from there", () => {
	const dir = game({ "src/app/server/main.server.ts": SERVER, "src/app/client/main.client.ts": CLIENT });
	createFeature(dir, "coins", undefined, { system: true });
	assert.ok(fs.existsSync(path.join(dir, "src/game/coins/server/coins-service.spec.ts")));
	assert.ok(fs.existsSync(path.join(dir, "tests/e2e/coins.luau")));
	assert.match(
		read(dir, "src/game/coins/server/coins-service.ts"),
		/from "\.\.\/\.\.\/\.\.\/platform\/network\/server\/rate-limit"/,
	);
	assert.match(read(dir, "src/app/server/main.server.ts"), /import "\.\.\/\.\.\/game\/coins\/server\/coins-service";/);
	assert.match(
		read(dir, "src/app/client/main.client.ts"),
		/import "\.\.\/\.\.\/game\/coins\/client\/coins-controller";/,
	);
});

test("makes only the server side with server: no network, controller or end-to-end test", () => {
	const dir = game({ "src/app/server/main.server.ts": SERVER, "src/app/client/main.client.ts": CLIENT }, false);
	const written = createFeature(dir, "lava", undefined, { server: true });
	assert.deepEqual(written.sort(), [
		"src/app/server/main.server.ts",
		"src/features/lava/server/lava-service.spec.ts",
		"src/features/lava/server/lava-service.ts",
	]);
	assert.ok(!fs.existsSync(path.join(dir, "tests")));
	assert.doesNotMatch(read(dir, "src/features/lava/server/lava-service.ts"), /Network|rateLimit/);
	assert.match(read(dir, "src/app/server/main.server.ts"), /features\/lava\/server\/lava-service/);
	assert.doesNotMatch(read(dir, "src/app/client/main.client.ts"), /lava/);
});

test("combines system and server, and keeps both to a place", () => {
	const dir = game({
		"projects/lobby/src/app/server/main.server.ts": SERVER,
		"projects/game/src/app/server/main.server.ts": SERVER,
	});
	createFeature(dir, "hazards", "lobby", { system: true, server: true });
	assert.ok(fs.existsSync(path.join(dir, "projects/lobby/src/game/hazards/server/hazards-service.ts")));
	assert.match(read(dir, "projects/lobby/src/app/server/main.server.ts"), /game\/hazards\/server\/hazards-service/);
	assert.doesNotMatch(read(dir, "projects/game/src/app/server/main.server.ts"), /hazards/);
});

test("reads the flags and fails on an unknown one in one line", () => {
	assert.deepEqual(parseArgs(["coins", "--system", "--server", "--component"]), {
		name: "coins",
		place: undefined,
		options: { system: true, server: true, component: true },
	});
	assert.equal(parseArgs(["shop", "lobby"]).place, "lobby");
	assert.equal(parseArgs(["shop", ""]).place, undefined);
	assert.throws(
		() => parseArgs(["shop", "--sever"]),
		/^Error: Unknown option "--sever"\. Usage: .*--system.*--server.*--component\]$/,
	);
});

const withComponents = (choice: string | undefined, files: Record<string, string>) =>
	game(
		{
			...files,
			"package.json": JSON.stringify({ baseplate: { addOns: choice === undefined ? {} : { components: choice } } }),
		},
		false,
	);
const MAINS = { "src/app/server/main.server.ts": SERVER, "src/app/client/main.client.ts": CLIENT };

test("makes a tagged-part behaviour with Flamework Components: the tag from the name, a rule, cleanup, a spec", () => {
	const dir = withComponents("flamework", MAINS);
	const written = createFeature(dir, "daily-lava", undefined, { component: true });
	assert.deepEqual(written.sort(), [
		"src/app/server/main.server.ts",
		"src/features/daily-lava/server/daily-lava-component.ts",
		"src/features/daily-lava/server/daily-lava-rule.spec.ts",
		"src/features/daily-lava/server/daily-lava-rule.ts",
	]);
	assert.ok(!fs.existsSync(path.join(dir, "tests")));
	const component = read(dir, "src/features/daily-lava/server/daily-lava-component.ts");
	assert.match(component, /@Component\(\{ tag: "DailyLava" \}\)/);
	assert.match(component, /this\.connection\?\.Disconnect\(\)/);
	assert.match(
		read(dir, "src/features/daily-lava/server/daily-lava-rule.ts"),
		/export function victimOf\(hit: BasePart\)/,
	);
	assert.match(read(dir, "src/app/server/main.server.ts"), /features\/daily-lava\/server\/daily-lava-component";/);
	assert.doesNotMatch(read(dir, "src/app/client/main.client.ts"), /lava/);
});

test("makes a tagged-part behaviour with jecs: a system with the rule and its spec, and a service feeding it", () => {
	const dir = withComponents("jecs", MAINS);
	const written = createFeature(dir, "lava", undefined, { component: true, system: true });
	assert.ok(written.includes("src/game/lava/server/lava-system.ts"), written.join("\n"));
	assert.ok(written.includes("src/game/lava/server/lava-system.spec.ts"));
	const service = read(dir, "src/game/lava/server/lava-service.ts");
	assert.match(service, /^\/\/ no-spec: /);
	assert.match(service, /GetTagged\("Lava"\)/);
	assert.match(service, /Destroy\(\)/);
	assert.match(read(dir, "src/app/server/main.server.ts"), /game\/lava\/server\/lava-service";/);
});

test("makes a plain CollectionService behaviour with a Janitor per part when the game has no components library", () => {
	for (const choice of ["none", undefined]) {
		const dir = withComponents(choice, MAINS);
		createFeature(dir, "lava", undefined, { component: true });
		const service = read(dir, "src/features/lava/server/lava-service.ts");
		assert.match(service, /GetTagged\("Lava"\)/);
		assert.match(service, /new Janitor\(\)/);
		assert.match(service, /\.Destroy\(\)/);
		assert.doesNotMatch(service, /@flamework\/components|jecs/);
		assert.match(read(dir, "src/features/lava/server/lava-service.spec.ts"), /service\.victimOf\(body\)/);
		assert.match(read(dir, "src/app/server/main.server.ts"), /features\/lava\/server\/lava-service";/);
	}
});

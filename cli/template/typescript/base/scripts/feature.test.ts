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

function game(files: Record<string, string>) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "feature-"));
	temps.push(dir);
	for (const [file, text] of Object.entries(files)) {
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

test("starts a feature in a single-place game: an empty service and controller, imported in the entry scripts", () => {
	const dir = game({ "src/app/server/main.server.ts": SERVER, "src/app/client/main.client.ts": CLIENT });
	const written = createFeature(dir, "daily-reward");
	assert.deepEqual(written.sort(), [
		"src/app/client/main.client.ts",
		"src/app/server/main.server.ts",
		"src/features/daily-reward/client/daily-reward-controller.ts",
		"src/features/daily-reward/server/daily-reward-service.ts",
	]);
	assert.equal(
		read(dir, "src/features/daily-reward/server/daily-reward-service.ts"),
		'import { type OnStart, Service } from "@flamework/core";\n\n@Service()\nexport class DailyRewardService implements OnStart {\n\tonStart() {}\n}\n',
	);
	assert.ok(!fs.existsSync(path.join(dir, "tests")), "no end-to-end test");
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
	assert.match(read(dir, "projects/lobby/src/app/server/main.server.ts"), /features\/queue\/server\/queue-service/);
	assert.doesNotMatch(read(dir, "projects/game/src/app/server/main.server.ts"), /queue/);
});

test("refuses a bad name, a place that isn't there and a feature that exists", () => {
	const dir = game({ "src/app/server/main.server.ts": SERVER, "src/app/client/main.client.ts": CLIENT });
	assert.throws(() => createFeature(dir, "Shop"), /kebab-case/);
	assert.throws(() => createFeature(dir, "shop", "lobby"), /one place/);
	createFeature(dir, "shop");
	assert.throws(() => createFeature(dir, "shop"), /already exists/);
});

test("makes a system in game/ and imports its service and controller", () => {
	const dir = game({ "src/app/server/main.server.ts": SERVER, "src/app/client/main.client.ts": CLIENT });
	createFeature(dir, "coins", undefined, { system: true });
	assert.ok(fs.existsSync(path.join(dir, "src/game/coins/server/coins-service.ts")));
	assert.match(read(dir, "src/app/server/main.server.ts"), /import "\.\.\/\.\.\/game\/coins\/server\/coins-service";/);
	assert.match(
		read(dir, "src/app/client/main.client.ts"),
		/import "\.\.\/\.\.\/game\/coins\/client\/coins-controller";/,
	);
});

test("makes only the server side with server: no controller", () => {
	const dir = game({ "src/app/server/main.server.ts": SERVER, "src/app/client/main.client.ts": CLIENT });
	const written = createFeature(dir, "lava", undefined, { server: true });
	assert.deepEqual(written.sort(), ["src/app/server/main.server.ts", "src/features/lava/server/lava-service.ts"]);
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
	assert.deepEqual(parseArgs(["coins", "--system", "--server"]), {
		name: "coins",
		place: undefined,
		options: { system: true, server: true },
	});
	assert.equal(parseArgs(["shop", "lobby"]).place, "lobby");
	assert.equal(parseArgs(["shop", ""]).place, undefined);
	assert.throws(
		() => parseArgs(["shop", "--sever"]),
		/^Error: Unknown option "--sever"\. Usage: .*--system.*--server\]$/,
	);
	assert.throws(() => parseArgs(["lava", "--component"]), /Unknown option "--component"/);
});

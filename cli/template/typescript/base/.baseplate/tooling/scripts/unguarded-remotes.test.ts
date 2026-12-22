import assert from "node:assert/strict";
import { test } from "node:test";
import { unguardedRemotes } from "./unguarded-remotes.ts";

const NETWORK = `import { Networking } from "@flamework/networking";

interface ClientToServer {
	click(): void;
	buy(item: string, amount: number): void;
	shop: { open(): void };
}

interface ServerToClient {
	clicksChanged(clicks: number): void;
}

export const ShopNetwork = Networking.createEvent<ClientToServer, ServerToClient>();
`;

function check(server: string, network = NETWORK, folder = "src/features/shop/server") {
	return unguardedRemotes(
		new Map([
			["src/features/shop/shared/shop-network.ts", network],
			[`${folder}/shop-service.ts`, `import { ShopNetwork } from "../shared/shop-network";\n${server}`],
		]),
	);
}

const remotes = (errors: string[]) => errors.map((error) => /"(\w+)"/.exec(error)?.[1]);

test("a remote with no middleware fails, and the message says what to do", () => {
	const errors = check("const events = ShopNetwork.createServer({});");
	assert.deepEqual(remotes(errors), ["click", "buy", "shop"]);
	assert.match(
		errors[0] ?? "",
		/^src\/features\/shop\/server\/shop-service\.ts: .*middleware that rate-limits it, `middleware: \{ click: \[<a rate limiter>\] \}`.*trusts-client/,
	);
});

test("the server's folder can have any name", () => {
	const errors = check("const events = ShopNetwork.createServer({});", NETWORK, "src/features/shop/services");
	assert.deepEqual(remotes(errors), ["click", "buy", "shop"]);
});

test("middleware entries guard their remotes, however the config is laid out", () => {
	const errors = check(`const events = ShopNetwork.createServer({
	middleware: {
		click: [rateLimit(20)],
		"buy": [rateLimit(5), (next) => (player, ...args) => next(player, ...args)],
		shop: { open: [rateLimit(1)] },
	},
});`);
	assert.deepEqual(errors, []);
});

test("an empty middleware list guards nothing", () => {
	const errors = check("ShopNetwork.createServer({ middleware: { click: [], buy: [ ], shop: {} } });");
	assert.deepEqual(remotes(errors), ["click", "buy", "shop"]);
});

test("trusts-client marks one handler, or the whole network", () => {
	const one =
		check(`const events = ShopNetwork.createServer({ middleware: { click: [rateLimit(20)], shop: { open: [rateLimit(1)] } } });
// trusts-client: buying is checked against the player's coins in the service
events.buy.connect(() => {});`);
	assert.deepEqual(one, []);
	const all = check(`// trusts-client: a test-only network
const events = ShopNetwork.createServer({});`);
	assert.deepEqual(all, []);
	const noReason = check(`const events = ShopNetwork.createServer({});
// trusts-client:
events.buy.connect(() => {});`);
	assert.deepEqual(remotes(noReason), ["click", "buy", "shop"]);
});

test("a remote that only starts Reflex's broadcast for its sender needs no middleware", () => {
	const network = `interface ClientToServer {\n\tstart(): void;\n}\nexport const StoreNetwork = Networking.createEvent<ClientToServer, {}>();`;
	const server = (handler: string) =>
		unguardedRemotes(
			new Map([
				["src/shared/store-network.ts", network],
				[
					"src/server/store.ts",
					`import { StoreNetwork } from "../shared/store-network";\nconst events = StoreNetwork.createServer({});\nconst broadcaster = createBroadcaster({ producers: slices });\n${handler}`,
				],
			]),
		);
	assert.deepEqual(server("events.start.connect((player) => broadcaster.start(player));"), []);
	assert.equal(server("events.start.connect((player) => broadcaster.start(other));").length, 1);
	assert.equal(server("events.start.connect((player) => { give(player); broadcaster.start(player); });").length, 1);
});

test("functions are checked too, and client code isn't", () => {
	const fn = NETWORK.replace("createEvent", "createFunction");
	assert.deepEqual(remotes(check("const fns = ShopNetwork.createServer({});", fn)), ["click", "buy", "shop"]);
	const client = unguardedRemotes(
		new Map([
			["src/features/shop/shared/shop-network.ts", NETWORK],
			[
				"src/features/shop/client/shop-controller.ts",
				`import { ShopNetwork } from "../shared/shop-network";\nShopNetwork.createClient({});`,
			],
		]),
	);
	assert.deepEqual(client, []);
});

test("a multi-place game's place reaches the network in projects/common", () => {
	const errors = unguardedRemotes(
		new Map([
			["projects/common/src/features/shop/shared/shop-network.ts", NETWORK],
			[
				"projects/lobby/src/features/lobby/server/lobby-service.ts",
				`import { ShopNetwork as Shop } from "../../../../../common/src/features/shop/shared/shop-network";\nShop.createServer({ middleware: { click: [rateLimit(20)] } });`,
			],
		]),
	);
	assert.deepEqual(remotes(errors), ["buy", "shop"]);
	assert.match(errors[0] ?? "", /projects\/common\/src\/features\/shop\/shared\/shop-network\.ts/);
});

test("finds the network an import names through tsconfig's baseUrl or paths, or through an index file", () => {
	const guarded = "createServer({ middleware: { click: [limit], buy: [limit], shop: { open: [limit] } } });";
	const other = NETWORK.replace("click(): void;", "jump(): void;");
	const serve = (specifier: string, call: string) =>
		unguardedRemotes(
			new Map([
				["src/shared/shop/network.ts", NETWORK],
				["src/shared/pets/network.ts", other],
				["src/server/shop.ts", `import { ShopNetwork } from "${specifier}";\nShopNetwork.${call}`],
			]),
		);
	for (const specifier of ["shared/shop/network", "@/shared/shop/network", "@shared/shop/network"]) {
		assert.deepEqual(serve(specifier, guarded), [], specifier);
		assert.deepEqual(remotes(serve(specifier, "createServer({});")), ["click", "buy", "shop"], specifier);
	}
	assert.deepEqual(remotes(serve("shared/pets/network", guarded)), ["jump"]);

	const exported = unguardedRemotes(
		new Map([
			["src/shared/shop/network.ts", NETWORK],
			["src/shared/index.ts", `export * from "./shop/network";`],
			["src/server/shop.ts", `import { ShopNetwork } from "../shared";\nShopNetwork.${guarded}`],
		]),
	);
	assert.deepEqual(exported, []);
});

test("a network created and served in one go, or with its remotes written in place, is checked too", () => {
	const taken = (code: string) => remotes(unguardedRemotes(new Map([["src/server/shop.ts", code]])));
	const inline = "Networking.createEvent<ClientToServer, {}>()\n\t.createServer({});";
	assert.deepEqual(taken(`interface ClientToServer { buy(): void }\nexport const events = ${inline}`), ["buy"]);
	const inPlace = "const Events = Networking.createEvent<{ buy(): void }, {}>();\nEvents.createServer({});";
	assert.deepEqual(taken(inPlace), ["buy"]);
});

test("remotes the check can't read fail rather than pass unchecked", () => {
	const create = "const Events = Networking.createEvent<ClientToServer, {}>();\nEvents.createServer({});";
	for (const code of [
		`import { ShopNetwork } from "@some/package";\nShopNetwork.createServer({});`,
		`import { ClientToServer } from "../shared/types";\n${create}`,
		`interface ClientToServer extends Shop {}\n${create}`,
		`type ClientToServer = { buy(): void } & Shop;\n${create}`,
	]) {
		const errors = unguardedRemotes(new Map([["src/server/shop.ts", code]]));
		assert.match(errors.join("\n"), /^src\/server\/shop\.ts: can't read which remotes \w+\.createServer takes/, code);
	}
});

test("flags a remote taken by hand, which nothing checks", () => {
	const errors = unguardedRemotes(new Map([["src/server/shop.ts", "// OnServerEvent\nbuy.OnServerEvent.Connect(f);"]]));
	assert.match(errors.join("\n"), /^src\/server\/shop\.ts:2: OnServerEvent takes what clients send with no type check/);
	const trusted = "// trusts-client: the handler checks the item\nbuy.OnServerEvent.Connect(f);";
	assert.deepEqual(unguardedRemotes(new Map([["src/server/shop.ts", trusted]])), []);
});

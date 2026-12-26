import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import type { Mount } from "./game.ts";
import { type SideGame, sideRestrictions, sideZones } from "./sides.ts";

const linter = (game: SideGame) =>
	new ESLint({
		cwd: path.resolve(import.meta.dirname, "../../.."),
		overrideConfigFile: true,
		baseConfig: [
			{
				files: ["**/*.ts"],
				languageOptions: { parser: tseslint.parser as never },
				plugins: { "@typescript-eslint": tseslint.plugin as never },
			},
			...(sideRestrictions(game) as never[]),
		],
	});

const mount = (folder: string, side: Mount["side"]): Mount => ({
	place: "game",
	path: folder,
	instance: [],
	side,
	optional: false,
});

const starter: SideGame = {
	mounts: (["server", "client", "shared"] as const).map((side) => mount(`src/${side}`, side)),
	roots: ["src"],
	starter: true,
	stack: [],
};
const eslint = linter(starter);

async function lint(file: string, code: string, using: ESLint = eslint) {
	const [result] = await using.lintText(code, { filePath: path.resolve(import.meta.dirname, "../../..", file) });
	return result?.messages.map((message) => message.message) ?? [];
}

test("refuses client-only APIs in server code, whichever way it reaches them", async () => {
	const server = "src/server/shop/shop-service.ts";
	for (const code of [
		`import { UserInputService } from "@rbxts/services";`,
		`import { ContextActionService as C } from "@rbxts/services";`,
		`const a = game.GetService("GuiService");`,
		`const p = Players.LocalPlayer;`,
		`const p = players.LocalPlayer;`,
		`RunService.RenderStepped.Connect(() => {});`,
		`RunService.BindToRenderStep("a", 1, () => {});`,
		`const c = Workspace.CurrentCamera;`,
		`StarterGui.SetCore("ResetButtonCallback", false);`,
	]) {
		const messages = await lint(server, code);
		assert.equal(messages.length, 1, code);
		assert.match(
			messages[0] ?? "",
			/runs only on the client: move this into client\/ and send the result through a remote/,
		);
	}
});

test("refuses server-only APIs in client code", async () => {
	const client = "src/client/main.client.ts";
	for (const code of [
		`import { DataStoreService } from "@rbxts/services";`,
		`import { Workspace, MessagingService } from "@rbxts/services";`,
		`import { MemoryStoreService, ServerStorage, ServerScriptService } from "@rbxts/services";`,
		`const s = game.GetService("ServerStorage");`,
		`HttpService.RequestAsync({ Url: "https://example.com" });`,
		`HttpService.GetAsync("https://example.com");`,
		`BadgeService.AwardBadge(1, 2);`,
		`BadgeService.AwardBadgeAsync(1, 2);`,
		`MarketplaceService.ProcessReceipt = () => 1;`,
		`part.SetNetworkOwner(undefined);`,
	]) {
		const messages = await lint(client, code);
		assert.ok(messages.length >= 1, code);
		assert.match(
			messages[0] ?? "",
			/runs only on the server: move this into server\/ and have the client ask for it through a remote/,
		);
	}
});

test("accepts what works on that side", async () => {
	assert.deepEqual(
		await lint(
			"src/server/shop/shop-service.ts",
			`import { Players, HttpService, MarketplaceService, ServerStorage, StarterGui } from "@rbxts/services";
			HttpService.JSONEncode({});
			MarketplaceService.ProcessReceipt = () => 1;
			const folder = StarterGui.FindFirstChild("Gui");
			Players.PlayerAdded.Connect(() => {});
			const players = Players.GetPlayers();
			const stored = ServerStorage.FindFirstChild("a");`,
		),
		[],
	);
	assert.deepEqual(
		await lint(
			"src/client/main.client.ts",
			`import { Players, UserInputService, RunService, HttpService, BadgeService, Workspace } from "@rbxts/services";
			import type { DataStoreService } from "@rbxts/services";
			const player = Players.LocalPlayer;
			UserInputService.InputBegan.Connect(() => {});
			RunService.RenderStepped.Connect(() => {});
			HttpService.JSONDecode("{}");
			BadgeService.UserHasBadgeAsync(1, 2);
			const camera = Workspace.CurrentCamera;`,
		),
		[],
	);
});

test("applies both lists to shared code, with the way out in the message", async () => {
	for (const file of ["src/shared/shop/shop-network.ts", "src/shared/data/a.ts"]) {
		const [client, server] = await Promise.all([
			lint(file, `const p = Players.LocalPlayer;`),
			lint(file, `import { DataStoreService } from "@rbxts/services";`),
		]);
		assert.match(client[0] ?? "", /shared\/ runs on both sides.*disable this rule on that line/);
		assert.match(server[0] ?? "", /runs only on the server, and shared\/ runs on both sides/);
	}
});

test("sends player data on the server through a data library, unless the line says why not", async () => {
	const messages = await lint(
		"src/server/leaderboard/leaderboard-service.ts",
		`import { DataStoreService } from "@rbxts/services";
		const store = DataStoreService.GetOrderedDataStore("wins");`,
	);
	assert.match(messages[0] ?? "", /data library/);
	assert.deepEqual(
		await lint(
			"src/server/leaderboard/leaderboard-service.ts",
			`// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- a leaderboard's ordered store
			import { DataStoreService } from "@rbxts/services";
			const store = DataStoreService.GetOrderedDataStore("wins");`,
		),
		[],
	);
});

test("an engine spec may test real DataStores", async () => {
	assert.deepEqual(
		await lint(
			"src/server/leaderboard/leaderboard.engine.spec.ts",
			`import { DataStoreService } from "@rbxts/services";
			export const store = DataStoreService.GetDataStore("wins");`,
		),
		[],
	);
});

test("leaves folders that are not side folders alone", async () => {
	assert.deepEqual(await lint("src/notes.ts", `const p = Players.LocalPlayer;`), []);
	assert.deepEqual(
		await lint(".baseplate/tooling/scripts/a.ts", `import { DataStoreService } from "@rbxts/services";`),
		[],
	);
});

test("a project written by hand has its sides from what it mounts, whatever the folders are called", async () => {
	const byHand: SideGame = {
		mounts: [mount("src/backend", "server"), mount("src/frontend", "client"), mount("src/common", "shared")],
		roots: ["src"],
		starter: false,
		stack: [],
	};
	const using = linter(byHand);
	const [client, server, shared] = await Promise.all([
		lint("src/backend/a.ts", `import { UserInputService } from "@rbxts/services";`, using),
		lint("src/frontend/a.ts", `import { DataStoreService } from "@rbxts/services";`, using),
		lint("src/common/a.ts", `const p = Players.LocalPlayer;`, using),
	]);
	assert.match(client[0] ?? "", /UserInputService runs only on the client/);
	assert.match(server[0] ?? "", /DataStoreService runs only on the server/);
	assert.match(shared[0] ?? "", /LocalPlayer runs only on the client, and shared\/ runs on both sides/);
	assert.deepEqual(
		await lint("src/server/a.ts", `const p = Players.LocalPlayer;`, using),
		[],
		"a folder's name says nothing",
	);
});

test("a data library is asked for only where the game uses one, or is a starter", async () => {
	const server = (starter: boolean, stack: SideGame["stack"]) =>
		linter({ mounts: [mount("src/server", "server")], roots: ["src"], starter, stack });
	const store = `import { DataStoreService } from "@rbxts/services";`;
	assert.deepEqual(await lint("src/server/a.ts", store, server(false, [])), []);
	assert.match(
		(await lint("src/server/a.ts", store, server(false, ["lapis"])))[0] ?? "",
		/goes through the game's data library \(Lapis\), not DataStoreService/,
	);
	assert.match((await lint("src/server/a.ts", store, server(true, [])))[0] ?? "", /data library/);
});

test("the zones keep each side's code from importing the other's, by mount", () => {
	const mounts = [mount("src/backend", "server"), mount("src/frontend", "client"), mount("src/common", "shared")];
	const zones = sideZones({ mounts });
	assert.deepEqual(
		zones.map(({ target, from }) => [target, from]),
		[
			["./src/common", ["./src/backend", "./src/frontend"]],
			["./src/frontend", ["./src/backend"]],
			["./src/backend", ["./src/frontend"]],
		],
	);
});

test("a folder mounted with another side inside a mounted folder is not part of it", async () => {
	const mounts = [mount("out", "shared"), mount("out/server", "server"), mount("out/server/api", "shared")];
	const zones = sideZones({ mounts });
	const { Minimatch } = await import("minimatch");
	const matches = (globs: string | string[], file: string) =>
		[globs].flat().some((glob) => new Minimatch(glob).match(`./${file}`));
	const [shared, api] = zones;
	assert.ok(shared && api);
	assert.equal(matches(shared.target, "out/Net.ts"), true);
	assert.equal(matches(shared.target, "out/util/Net.ts"), true);
	assert.equal(matches(shared.target, "out/server/Main.ts"), false, "inside the server's folder");
	assert.equal(matches(shared.target, "out/server/api/Route.ts"), false);
	assert.equal(matches(shared.from, "out/server/Main.ts"), true, "shared code can't import it");
	assert.equal(matches(shared.from, "out/server/api/Route.ts"), false, "shared again inside it");
	assert.equal(matches(shared.from, "out/Net.ts"), false);
	assert.equal(api.target, "./out/server/api", "a shared folder inside it is a zone of its own");
});

test("refuses creating a class Roblox has deprecated, on every side", async () => {
	for (const file of ["src/server/a.ts", "src/client/a.ts", "src/shared/a.ts"]) {
		const messages = await lint(file, `new Instance("BodyVelocity");\nnew Instance("Part");\n`);
		assert.equal(messages.length, 1, file);
		assert.match(messages[0] ?? "", /BodyVelocity: use LinearVelocity\./);
	}
});

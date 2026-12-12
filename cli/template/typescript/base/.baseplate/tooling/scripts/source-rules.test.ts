import assert from "node:assert/strict";
import { test } from "node:test";
import { disableErrors, duplicateErrors, mountedScopes, packageErrors, startErrors } from "./source-rules.ts";

test("an eslint-disable comment says why", () => {
	const source = [
		"// eslint-disable-next-line roblox-ts/no-any -- the package's types are wrong",
		"// eslint-disable-next-line roblox-ts/no-any",
		"const a = 1; // eslint-disable-line prefer-const",
		"/* eslint-disable no-console -- a debug script */",
		"/* eslint-disable */",
		"// eslint-disable-next-line x -- ",
	].join("\n");
	assert.deepEqual(
		disableErrors("a.ts", source).map((error) => error.split(":").slice(0, 2).join(":")),
		["a.ts:2", "a.ts:3", "a.ts:5", "a.ts:6"],
	);
});

test("runtime packages come from a scope the game mounts", () => {
	const mounted = mountedScopes([
		"node_modules/@rbxts",
		"node_modules/@quenty",
		"include",
		"node_modules/@rbxts/react",
	]);
	assert.deepEqual([...mounted], ["@rbxts", "@quenty"]);
	const json = JSON.stringify({
		dependencies: { "@rbxts/react": "1", "@quenty/loader": "1", "@flamework/core": "1", lodash: "4" },
	});
	assert.deepEqual(
		packageErrors(json, mounted).map((error) => error.split(" ")[1]),
		["@flamework/core", "lodash"],
	);
	assert.match(packageErrors(json, mounted)[0] ?? "", /mount @flamework .* in default\.project\.json/);
});

test("a package whose state the game shares, in two versions, is an error; a stateless one isn't", () => {
	const lockfile = [
		"packages:",
		"",
		"  '@rbxts/ripple@0.9.3':",
		"  '@rbxts/ripple@0.10.2':",
		"  '@rbxts/react@17.3.13-ts.1':",
		"  '@rbxts-js/shared@17.3.7-ts.1':",
		"  '@rbxts/t@2.2.1':",
		"  '@rbxts/t@3.2.1':",
		"  '@rbxts-js/shared@17.3.13-ts.2':",
		"",
		"snapshots:",
		"",
		"  '@rbxts/react@17.3.13-ts.1':",
		"  '@rbxts/pretty-react-hooks@0.6.4(@rbxts/react@17.3.13-ts.1)':",
	].join("\n");
	assert.deepEqual(
		duplicateErrors(lockfile).map((error) => error.split(" is installed")[0]),
		["pnpm-lock.yaml: @rbxts/ripple"],
	);
});

test("a Flamework class is anywhere in the folder of its side", () => {
	const service = "@Service()\nexport class ShopService {}\n";
	const controller = "@Controller()\nexport class ShopController {}\n";
	assert.deepEqual(startErrors("src/server/features/shop/shop-service.ts", service), []);
	assert.deepEqual(startErrors("src/server/features/shop/internal/shop-service.ts", service), []);
	assert.deepEqual(startErrors("src/client/app/ui-controller.tsx", controller), []);
	assert.deepEqual(
		startErrors("src/server/features/spinner/spinner-component.ts", '@Component({ tag: "Spinner" })\n'),
		[],
	);
	assert.match(startErrors("src/server/features/shop/shop.ts", service)[0] ?? "", /never starts/);
	assert.match(startErrors("src/shared/features/shop/shop-service.ts", service)[0] ?? "", /never starts/);
	assert.match(startErrors("src/client/features/shop/shop-service.ts", service)[0] ?? "", /never starts/);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { mountsByFeature, namesakeErrors, sideFolderErrors } from "./side-folders.ts";

const sideRoots = ["src/server", "src/client", "src/shared"];

test("code sits in a side folder, and no side folder in another", () => {
	assert.deepEqual(sideFolderErrors(["src/server/coins.ts", "src/client/ui/coins.tsx"], ["src"], sideRoots), []);
	assert.match(sideFolderErrors(["src/coins.ts"], ["src"], sideRoots)[0] ?? "", /holds three folders/);
	const nested = sideFolderErrors(["src/server/shop/client/a.ts", "src/server/shop/client/b.ts"], ["src"], sideRoots);
	assert.equal(nested.length, 1, "once per folder");
	assert.match(nested[0] ?? "", /goes in src\/client\//);
});

test("a game whose project file mounts sides inside features keeps them there", () => {
	assert.equal(mountsByFeature(["src/server", "src/client", "src/shared"], sideRoots), false);
	assert.equal(mountsByFeature(["src/server/shop", "src/client"], sideRoots), false);
	assert.equal(mountsByFeature(["src/features/shop/server", "src/app/client"], sideRoots), true);

	const errors = (...files: string[]) => sideFolderErrors(files, ["src"], sideRoots, true);
	assert.deepEqual(errors("src/features/shop/server/shop-service.ts", "src/app/client/app.tsx"), []);
	assert.match(errors("src/features/shop/prices.ts")[0] ?? "", /in no server\/, client\/ or shared\/ folder/);
	assert.match(errors("src/shop/shared/server/save.ts")[0] ?? "", /goes in src\/shop\/server\//);
});

test("a script and a module in one folder have different names", () => {
	const clash = namesakeErrors(["src/server/shop/Shop.luau", "src/server/shop/Shop.server.luau"]);
	assert.equal(clash.length, 1);
	assert.match(clash[0] ?? "", /^src\/server\/shop\/Shop\.server\.luau: it and Shop\.luau are both named Shop/);
	assert.equal(namesakeErrors(["src/client/app.tsx", "src/client/app.client.ts"]).length, 1);
	assert.deepEqual(
		namesakeErrors([
			"src/server/shop/Shop.server.luau",
			"src/server/shop/ShopService.luau",
			"src/server/shop/ShopService.spec.luau",
			"src/client/shop/Shop.luau",
			"src/shared/Boot.server.luau",
			"src/shared/Boot.client.luau",
		]),
		[],
	);
});

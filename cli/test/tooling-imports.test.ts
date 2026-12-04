import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { toolingImports } from "../src/domain/game/tooling-imports.ts";
import { tempDir, test } from "./helpers.ts";

const write = (dir: string, file: string, text: string) => {
	fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
	fs.writeFileSync(path.join(dir, file), text);
};

test("points a game's configs at the modules' new home in the tooling's lib/", () => {
	const dir = tempDir();
	write(
		dir,
		"eslint.config.ts",
		'import { gameModel } from "./.baseplate/tooling/hooks/game.ts";\nimport { readRules } from "./.baseplate/tooling/scripts/rules.ts";\nimport { sideZones } from "./.baseplate/tooling/scripts/sides.ts";\n',
	);
	write(
		dir,
		"projects/lobby/jest.config.ts",
		'import { pathsIn } from "../../.baseplate/tooling/scripts/rojo-project.ts";\n',
	);
	write(dir, "rbx-forge.config.ts", 'import type { ForgeConfig } from "rbx-forge";\n');
	assert.deepEqual(toolingImports(dir), {
		"eslint.config.ts":
			'import { gameModel } from "./.baseplate/tooling/lib/game.ts";\nimport { readRules } from "./.baseplate/tooling/lib/rules.ts";\nimport { sideZones } from "./.baseplate/tooling/lib/sides.ts";\n',
		"projects/lobby/jest.config.ts": 'import { pathsIn } from "../../.baseplate/tooling/lib/rojo-project.ts";\n',
	});
});

test("leaves an import of a script that stayed in scripts/", () => {
	const dir = tempDir();
	write(dir, "jest.config.ts", 'import { x } from "./.baseplate/tooling/scripts/steps.ts";\n');
	assert.deepEqual(toolingImports(dir), {});
});

test("passes over a folder named like a config", () => {
	const dir = tempDir();
	fs.mkdirSync(path.join(dir, "vite.config.ts"));
	assert.deepEqual(toolingImports(dir), {});
});

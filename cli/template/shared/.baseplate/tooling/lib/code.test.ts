import assert from "node:assert/strict";
import { test } from "node:test";
import { luauCode, typescriptCode } from "./code.ts";

test("comments become spaces on the lines they were, and strings stay", () => {
	assert.equal(luauCode('local a = 1 -- note\nlocal b = "--not"'), 'local a = 1        \nlocal b = "--not"');
	assert.equal(luauCode("--[[ one\ntwo ]]x"), "        \n      x");
	assert.equal(luauCode("--[==[ a ]] ]==]y"), "                y");
	assert.equal(luauCode("local s = [[a -- b]]"), "local s =           ");
	assert.equal(
		typescriptCode('const a = 1; // note\nconst u = "http://x";'),
		'const a = 1;        \nconst u = "http://x";',
	);
	assert.equal(typescriptCode("/* a\nb */c"), "    \n    c");
	// biome-ignore lint/suspicious/noTemplateCurlyInString: a TypeScript template string, as code under test
	assert.equal(typescriptCode("const t = `// ${x}`;"), "const t = `// ${x}`;");
});

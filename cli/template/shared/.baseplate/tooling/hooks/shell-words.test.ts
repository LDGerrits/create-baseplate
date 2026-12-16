import assert from "node:assert/strict";
import { test } from "node:test";
import { commandsIn, commandsOf, runsScript } from "./shell-words.ts";

test("commandsOf reads the commands of a shell line, and a quoted string is one word", () => {
	assert.deepEqual(commandsOf("cd a; node b.ts && echo 'x; y' | cat"), [
		["cd", "a"],
		["node", "b.ts"],
		["echo", "x; y"],
		["cat"],
	]);
	assert.deepEqual(commandsOf('echo $(node a.ts) "it\'s"'), [["echo"], ["node", "a.ts"], ["it's"]]);
});

test("runsScript finds a script a runtime runs, however it is reached, and not one a command only names", () => {
	const runs = (command: string) => runsScript(command, "baseline.ts");
	for (const command of [
		"node .baseplate/tooling/scripts/baseline.ts",
		"node baselin?.ts",
		"node .baseplate/tooling/scripts/base*.ts",
		"mise exec -- node .baseplate/tooling/scripts/baseline.ts",
		"mise x -- node baseline.ts",
		"cd .baseplate/tooling/scripts; node baseline.ts",
		"FOO=1 node ./baseline.ts",
		"sudo -E node baseline.ts",
		'node "./baseline.ts"',
		'sh -c "node baseline.ts"',
		"bash -c 'cd x && node baseline.ts'",
		"echo $(node baseline.ts)",
		"pnpm exec node baseline.ts",
		"pnpm --dir . exec node baseline.ts",
		"pnpm -C game --silent exec node baseline.ts",
		"npm --prefix=. exec -- node baseline.ts",
		"tsx baseline.ts",
	]) {
		assert.ok(runs(command), command);
	}
	for (const command of [
		"grep -n node .baseplate/tooling/scripts/baseline.ts",
		"git commit -m 'explain why node runs baseline.ts once'",
		'echo "node baseline.ts"',
		"cat baseline.ts",
		"node other.ts baseline",
		"node -e 'x' notbaseline.ts",
	]) {
		assert.ok(!runs(command), command);
	}
});

test("commandsIn lists the commands a line runs, shell bodies too, and no text that is only quoted", () => {
	assert.deepEqual(commandsIn('echo "mise run publish" >> notes.txt'), [
		["echo", "mise run publish", ">>", "notes.txt"],
	]);
	assert.deepEqual(commandsIn("a && bash -lc 'b; c'"), [["a"], ["bash", "-lc", "b; c"], ["b"], ["c"]]);
	assert.deepEqual(commandsIn("eval 'x y'"), [
		["eval", "x y"],
		["x", "y"],
	]);
});

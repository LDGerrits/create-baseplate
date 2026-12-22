import assert from "node:assert/strict";
import { test } from "node:test";
import { commandsIn, commandsOf, placed, runsScript } from "./shell-words.ts";

test("commandsOf reads the commands of a shell line, and a quoted string is one word", () => {
	const words = (line: string) => commandsOf(line).map((command) => command.words);
	assert.deepEqual(words("cd a; node b.ts && echo 'x; y' | cat"), [
		["cd", "a"],
		["node", "b.ts"],
		["echo", "x; y"],
		["cat"],
	]);
	assert.deepEqual(words('echo $(node a.ts) "it\'s"'), [
		["node", "a.ts"],
		["echo", "$()", "it's"],
	]);
});

test("commandsOf keeps redirections, here-documents and pipes apart from the words", () => {
	const [cat, sh] = commandsOf("cat 2>&1 > a.md <<-'EOF' | sh -s < b\n\t`x` $(y)\n\tEOF\n");
	assert.deepEqual([cat?.words, cat?.writes, cat?.input], [["cat"], ["a.md"], "\t`x` $(y)\n"]);
	assert.equal(cat?.pipe, sh);
	assert.deepEqual([sh?.words, sh?.reads], [["sh", "-s"], ["b"]]);
	const expanded = commandsOf("cat <<EOF\n$(date) and `ls`\nEOF\npwd");
	assert.deepEqual(
		expanded.map((command) => command.words),
		[["cat"], ["date"], ["ls"], ["pwd"]],
	);
});

test("runsScript finds a script a runtime runs, however it is reached, and not one a command only names", () => {
	const runs = (command: string) => runsScript(placed(command, "/game"), "baseline.ts");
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
	const words = (line: string) => commandsIn(line).map((command) => command.words);
	assert.deepEqual(words('echo "mise run publish" >> notes.txt'), [["echo", "mise run publish"]]);
	assert.deepEqual(words("a && bash -lc 'b; c'"), [["a"], ["bash", "-lc", "b; c"], ["b"], ["c"]]);
	assert.deepEqual(words("eval 'x y'"), [
		["eval", "x y"],
		["x", "y"],
	]);
});

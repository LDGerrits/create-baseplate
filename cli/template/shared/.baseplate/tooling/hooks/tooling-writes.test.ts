import assert from "node:assert/strict";
import test from "node:test";
import { placed } from "./shell-words.ts";
import { writesTooling } from "./tooling-writes.ts";

const writes = (command: string) => placed(command, "/game").some((one) => writesTooling(one, "/game"));

test("a command that writes into Baseplate's folder is caught", () => {
	for (const command of [
		"echo x > .baseplate/tooling/scripts/check.ts",
		'cat a >> "./.baseplate/tooling/tasks.toml"',
		"sed -i 's/a b/c/' .baseplate/tooling/lib/rules.ts",
		"rm -rf .baseplate",
		"mise run check; cp /tmp/check.ts .baseplate/tooling/scripts/check.ts",
		"echo x | tee .baseplate/agent-files.json",
	]) {
		assert.equal(writes(command), true, command);
	}
});

test("reading it, its packages and the game's record are left alone", () => {
	for (const command of [
		"cat .baseplate/tooling/scripts/check.ts",
		"grep -r check .baseplate > /tmp/found.txt",
		"cp .baseplate/tooling/tasks.toml /tmp/",
		"rm -rf .baseplate/tooling/node_modules",
		"sed -i s/a/b/ .baseplate/project.json",
		"sed -n 1p .baseplate/tooling/tasks.toml",
		'git commit -m "rm .baseplate from the docs"',
		"rm AGENTS.md.baseplate-new",
	]) {
		assert.equal(writes(command), false, command);
	}
});

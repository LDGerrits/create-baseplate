import assert from "node:assert/strict";
import { test } from "node:test";
import { changesTree, generatedWrites } from "./written.ts";

test("a shell edit of a generated file is reported, a generator's write isn't", () => {
	assert.equal(generatedWrites("sed -i 's/a/b/' game.project.json", ["game.project.json"]).length, 1);
	assert.match(generatedWrites("sed -i 's/a/b/' game.project.json", ["game.project.json"])[0] ?? "", /is generated/);
	assert.deepEqual(generatedWrites("mise run generate", ["game.project.json"]), []);
	assert.deepEqual(generatedWrites("./play.sh 'wait 1'", ["game.project.json"]), [], "a script that runs a task");
	assert.deepEqual(generatedWrites("sleep 5", ["game.project.json"]), [], "written by another process meanwhile");
	assert.deepEqual(generatedWrites("sed -i 's/a/b/' src/a.luau", ["src/a.luau"]), []);
});

test("knows the git commands that bring in others' files, which the edit hook leaves alone", () => {
	for (const command of [
		"git checkout main",
		"git switch -c fix",
		"git pull --rebase",
		"git -C . merge origin/main",
		"git stash pop",
		"git restore src/a.ts",
		"git fetch && git rebase origin/main",
		"git reset --hard HEAD~1",
		"git cherry-pick abc123",
		"git revert HEAD",
		"git am fix.patch",
		"gh pr checkout 12",
	]) {
		assert.equal(changesTree(command), true, command);
	}
	for (const command of [
		"git status",
		"git commit -m 'checkout the shop'",
		"git add -A",
		"git diff",
		"echo git checkout main",
		"sed -i 's/a/b/' src/a.ts",
	]) {
		assert.equal(changesTree(command), false, command);
	}
});

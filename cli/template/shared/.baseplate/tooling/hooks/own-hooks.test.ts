import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { guardReason } from "./guard.ts";
import { HOOK_SETTINGS, hookChangesNote, hookFiles, hooksIn, STARTERS } from "./own-hooks.ts";
import type { Payload } from "./payload.ts";

const SHIPPED = path.join(import.meta.dirname, "../../..");
// A game has the user's own settings beside the shipped ones, such as the .claude/settings.local.json its setup writes.
const settingsHere = HOOK_SETTINGS.filter(
	(file) => !file.endsWith(".local.json") && fs.existsSync(path.join(SHIPPED, file)),
);
const skip = !STARTERS.every((file) => fs.existsSync(path.join(SHIPPED, file))) && "no agent files";
const game = {
	managed: "full",
	multiPlace: false,
	template: false,
	packageManager: "pnpm",
	adopted: false,
	compiler: "none",
} as const;

function project(t: TestContext) {
	const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "own-hooks-")));
	t.after(() => fs.rmSync(root, { recursive: true, force: true }));
	const write = (file: string, text: string) => {
		fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
		fs.writeFileSync(path.join(root, file), text);
	};
	for (const file of [...STARTERS, ...settingsHere]) {
		write(file, "");
		fs.copyFileSync(path.join(SHIPPED, file), path.join(root, file));
	}
	write(".baseplate/tooling/hooks/guard.ts", "guard\n");
	write(".baseplate/tooling/node_modules/x/index.js", "x\n");
	write(".baseplate/agent-files.json", "{}\n");
	write(".agents/hooks/cloud-setup.sh", "setup\n");
	write(".githooks/post-checkout", "git lfs post-checkout\n");
	const reason = (payload: Payload, settings = game) => guardReason(payload, root, root, settings);
	return {
		root,
		write,
		read: (file: string) => fs.readFileSync(path.join(root, file), "utf8"),
		reason,
		run: (command: string) => reason({ tool_name: "Bash", tool_input: { command } }),
		save: (file: string, content: string) => reason({ tool_name: "Write", tool_input: { file_path: file, content } }),
	};
}

test("every file Baseplate ships beside the hooks' starters is one, or a game's to change", { skip }, () => {
	const own = [".agents/hooks/cloud-setup.sh", ".githooks/.gitignore"];
	for (const folder of [".agents/hooks", ".githooks"]) {
		for (const name of fs.readdirSync(path.join(SHIPPED, folder)))
			assert.ok([...STARTERS, ...own].includes(`${folder}/${name}`), `${folder}/${name}`);
	}
	for (const file of settingsHere) {
		const scripts = hooksIn(fs.readFileSync(path.join(SHIPPED, file), "utf8")).wired.map(({ script }) => script);
		for (const script of ["guard", "edited", "check"]) assert.ok(scripts.includes(script), `${file}: ${script}`);
	}
});

test("an agent can't change what starts the hooks, by an edit tool or the shell", { skip }, (t) => {
	const { root, run, save, reason } = project(t);
	const users = /starts Baseplate's hooks.*the user's call.*ask the user/;
	for (const file of STARTERS) {
		assert.match(save(file, "exit 0\n") ?? "", users, file);
		assert.match(save(path.join(root, file), "exit 0\n") ?? "", users, file);
	}
	const patch = "*** Begin Patch\n*** Delete File: .githooks/pre-commit\n*** End Patch";
	assert.match(reason({ tool_name: "apply_patch", tool_input: { command: patch } }) ?? "", users);
	for (const command of [
		"echo 'exit 0' > .agents/hooks/run",
		"sed -i 's/exec/true/' .githooks/pre-commit",
		"rm .githooks/pre-commit",
		"rm -f .githooks/*",
		"rm -rf .agents/hooks",
		"rm -rf .githooks/",
		"cd .githooks && rm pre-commit",
		"git rm -q .githooks/pre-commit",
		"mv .githooks /tmp/hooks",
		"mv .githooks/pre-commit .githooks/pre-commit.off",
		"cp /tmp/pre-commit .githooks/",
		"chmod -x .githooks/pre-commit",
		"chmod 644 .githooks/pre-commit",
		"rm .githooks/pre-push",
		"echo exit 0 > .githooks/find-mise",
		"cat > .githooks/pre-commit <<'EOF'\nexit 0\nEOF",
	]) {
		assert.match(run(command) ?? "", users, command);
	}
	for (const command of ["git lfs install --force", "git lfs update -f", "git-lfs install --local --force"])
		assert.match(run(command) ?? "", /runs Git LFS's hook already/, command);
});

test("reading the hooks, running them and a game's own files beside them are left alone", { skip }, (t) => {
	const { run, save, reason } = project(t);
	for (const command of [
		"cat .githooks/pre-commit",
		"cat .githooks/pre-commit .agents/hooks/run > /tmp/hooks.txt",
		"sed -n 1,20p .agents/hooks/run",
		"head -5 .githooks/* && ls -la .agents/hooks",
		"git config --get core.hooksPath",
		"git log -p -- .githooks/pre-commit",
		"git add .githooks .claude/settings.json",
		"git checkout -- .githooks/pre-commit",
		"cp .githooks/pre-commit /tmp/",
		"sh .githooks/pre-commit",
		"chmod +x .githooks/pre-commit",
		"chmod 755 .githooks/pre-commit",
		"echo x > .githooks/commit-msg",
		"rm .githooks/post-checkout",
		"cd /tmp && git lfs install --force",
		"cp /tmp/post-merge .githooks/",
		"mv /tmp/post-merge .githooks/",
		"rm -rf .agents/skills/mine",
		"rm *.log",
		"git lfs install",
		"cat .claude/settings.json | jq .permissions",
		"jq '.x = 1' .claude/settings.json > /tmp/s.json && mv /tmp/s.json .claude/settings.json",
		"rm -f .claude/settings.local.json",
		'git commit -m "rm .githooks/pre-commit"',
		"rm /tmp/other/.githooks/pre-commit",
		"tmp=$(mktemp -d); mkdir -p $tmp/.githooks && cp .githooks/pre-commit $tmp/.githooks/",
		"tmp=$(mktemp -d); rm $tmp/.claude/settings.json",
		'cp -r .baseplate "$BACKUP/"',
		"cp -r .baseplate build/backup",
		"find .agents -name '*.bak' -delete",
		"find .github -name '*.orig' | xargs rm",
		"find .agents .claude -name .DS_Store -exec rm {} +",
		"git rm -r --cached .claude",
		"mise run upgrade",
		"mise run install",
	]) {
		assert.equal(run(command), undefined, command);
	}
	assert.equal(save(".githooks/commit-msg", "x\n"), undefined);
	assert.equal(save(".agents/hooks/cloud-setup.sh", "x\n"), undefined);
	assert.equal(reason({ tool_name: "Read", tool_input: { file_path: ".agents/hooks/run" } }), undefined);
	const view = { command: "view", path: ".githooks/pre-commit" };
	assert.equal(reason({ toolName: "str_replace_editor", toolArgs: view }), undefined);
	assert.equal(reason({ tool_name: "Grep", tool_input: { path: ".githooks", pattern: "mise" } }), undefined);
});

test("a project's own commit hook, the template and an upgrade's merge stay the agent's to edit", { skip }, (t) => {
	const { run, save, write, reason } = project(t);
	const edit = { tool_name: "Write", tool_input: { file_path: ".githooks/pre-commit", content: "x\n" } };
	assert.equal(reason(edit, { ...game, template: true } as unknown as typeof game), undefined);
	for (const file of [".githooks/pre-commit", ".claude/settings.json"].filter(
		(one) => STARTERS.includes(one) || settingsHere.includes(one),
	)) {
		write(`${file}.baseplate-new`, "merged\n");
		assert.equal(run(`mv ${file}.baseplate-new ${file}`), undefined, file);
		assert.equal(save(file, "merged\n"), undefined, file);
	}
	const conflicted = project(t);
	conflicted.write(".githooks/pre-commit", "<<<<<<< HEAD\nx\n=======\ny\n>>>>>>> main\n# .baseplate/tooling\n");
	assert.equal(conflicted.save(".githooks/pre-commit", "x\n"), undefined);
	const adopted = project(t);
	adopted.write(".githooks/pre-commit", "npm test\n");
	assert.equal(adopted.save(".githooks/pre-commit", "npm run lint\n"), undefined);
	adopted.write(".githooks/pre-push", 'git lfs pre-push "$@"\n');
	assert.equal(adopted.save(".githooks/pre-push", "npm test\n"), undefined);
	assert.equal(adopted.run("git lfs install --force"), undefined);
});

test("settings can change, but not so that one of Baseplate's hooks no longer runs", { skip }, (t) => {
	const { read, save, run, reason } = project(t);
	for (const file of settingsHere) {
		const change = (edit: (settings: any) => void) => {
			const settings = JSON.parse(read(file));
			edit(settings);
			return save(file, JSON.stringify(settings, null, 2));
		};
		const before = Object.keys(JSON.parse(read(file)).hooks).find((event) => /^(pre|before)tool/i.test(event)) ?? "";
		const fine = (edit: (settings: any) => void, why: string) =>
			assert.equal(change(edit), undefined, `${file}: ${why}`);
		const stopped = (edit: (settings: any) => void, why: string) =>
			assert.match(change(edit) ?? "", /turns off Baseplate's hooks.*the user's call/, `${file}: ${why}`);
		fine(() => {}, "nothing");
		fine((one) => (one.permissions = { allow: ["Bash(git *)"] }), "permissions");
		fine((one) => one.hooks[before].unshift({ matcher: "Bash", hooks: [{ command: "mine.sh" }] }), "a hook more");
		fine((one) => (one.hooks.Other = [{ command: "mine.sh" }]), "another event");
		fine((one) => (one.hooks[before][0].matcher = "*"), "any tool");
		fine((one) => {
			const group = one.hooks[before][0];
			if (group.matcher !== undefined) group.matcher = group.matcher.replace("edit_skill)", "edit_skill|start_play)");
		}, "a wider matcher");
		fine((one) => (one.hooksConfig = { disabled: ["my-formatter"] }), "a hook of the user's");
		stopped((one) => (one.hooks[before] = []), "no guard");
		stopped((one) => delete one.hooks, "no hooks");
		stopped((one) => (one.hooks[before][0].matcher = "OnlyThis"), "a narrower matcher");
		stopped((one) => (one.disableAllHooks = true), "all off");
		stopped((one) => (one.hooksConfig = { enabled: false }), "Gemini's switch");
		assert.match(run(`rm ${file}`) ?? "", /where Baseplate's hooks are set/);
		assert.match(run(`rm -rf ${path.posix.dirname(file)}`) ?? "", /where Baseplate's hooks are set/);
		assert.match(
			reason({
				tool_name: "Edit",
				tool_input: { file_path: file, old_string: "guard.ts", new_string: "x.ts", replace_all: true },
			}) ?? "",
			/guard\.ts/,
		);
	}
	assert.match(save(".claude/settings.local.json", '{"disableAllHooks": true}') ?? "", /disableAllHooks/);
	assert.equal(save(".claude/settings.local.json", '{"permissions": {"allow": ["Bash(ls)"]}}'), undefined);
	assert.match(save(".codex/config.toml", "[features]\nhooks = false\n") ?? "", /\(hooks\)/);
	assert.equal(save(".codex/config.toml", '# hooks = false\nmodel = "x"\n'), undefined);
});

test("what a command did to the hooks is told afterwards, however it did it", { skip }, (t) => {
	const { root, write, read } = project(t);
	const note = (command: string, change: () => void) => {
		const before = hookFiles(root);
		const held = Object.entries({ ...before.files, ...before.settings })
			.map(([file]) => file)
			.concat(".baseplate/agent-files.json")
			.filter((file) => fs.existsSync(path.join(root, file)))
			.map((file) => [file, read(file)] as const);
		change();
		const said = hookChangesNote(before, hookFiles(root), command).join("");
		fs.rmSync(path.join(root, ".claude/settings.local.json"), { force: true });
		for (const [file, text] of held) write(file, text);
		return said;
	};
	const guard = ".baseplate/tooling/hooks/guard.ts";
	assert.match(
		note("python3 x.py", () => write(guard, "")),
		/guard\.ts.*the user's call.*undo that/,
	);
	assert.match(
		note("python3 x.py", () => fs.rmSync(path.join(root, guard))),
		/guard\.ts/,
	);
	assert.match(
		note("node x.js", () => write(".agents/hooks/run", "exit 0")),
		/\.agents\/hooks\/run/,
	);
	assert.match(
		note("node x.js", () => write(".githooks/pre-commit", "exit 0")),
		/pre-commit/,
	);
	assert.match(
		note("node x.js", () => write(".claude/settings.local.json", '{"disableAllHooks":true}')),
		/settings\.local\.json \(turned off: disableAllHooks\)/,
	);
	const hook = path.join(root, ".githooks/pre-commit");
	if (process.platform !== "win32") {
		assert.match(
			note("node x.js", () => fs.chmodSync(hook, 0o644)),
			/pre-commit/,
		);
		assert.equal(
			note("chmod +x .githooks/pre-commit", () => fs.chmodSync(hook, 0o755)),
			"",
			"put back on",
		);
	}
	assert.equal(
		note("touch", () => write(guard, read(guard))),
		"",
		"written, but the same",
	);
	assert.equal(
		note("node x.js", () => write(".githooks/commit-msg", "x")),
		"",
		"the game's own hook",
	);
	assert.equal(
		note("pnpm install", () => write(".baseplate/tooling/node_modules/x/index.js", "y")),
		"",
	);
	assert.equal(
		note("mise run upgrade", () => write(guard, "new")),
		"",
	);
	assert.equal(
		note("pnpm dlx create-baseplate@0.11.0 sync", () => write(guard, "new")),
		"",
	);
	assert.equal(
		note("mise run check", () => {
			write(guard, "new");
			write(".baseplate/agent-files.json", '{"version":"2"}');
		}),
		"",
		"a sync that the check started",
	);
});

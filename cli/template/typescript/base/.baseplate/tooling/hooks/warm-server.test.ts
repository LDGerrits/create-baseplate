import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { ask, socketPath } from "./eslint-server.ts";

const TOOLING = path.join(import.meta.dirname, "..");
const PACKAGES = path.join(TOOLING, "../../node_modules");

const CONFIG = `import tseslint from "typescript-eslint";
export default tseslint.config({
	files: ["src/**/*.ts"],
	extends: [tseslint.configs.base],
	languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
	rules: { "@typescript-eslint/no-unsafe-return": "error" },
});
`;

// What a compile leaves at the root, with new text each time, as Flamework and Rojo do.
const MISE = `#!/bin/sh
case "$*" in
*compile*) for file in flamework.build sourcemap.json game.project.json; do echo "{ \\"time\\": \\"$(date) $$\\" }" >"$file"; done ;;
*env*) echo "{}" ;;
esac
`;

test("one ESLint server lasts through edits that the hook type-checks, and sees what they change", {
	skip: process.platform === "win32" && "mise and Biome are shell scripts here",
}, async (t) => {
	const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "warm-server-")));
	t.after(() => fs.rmSync(root, { recursive: true, force: true }));
	const write = (file: string, text: string, mode = 0o644) => {
		fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
		fs.writeFileSync(path.join(root, file), text, { mode });
	};
	for (const folder of ["hooks", "lib", "scripts"])
		fs.cpSync(path.join(TOOLING, folder), path.join(root, ".baseplate/tooling", folder), { recursive: true });
	write(".baseplate/tooling/node_modules/.modules.yaml", "");
	fs.symlinkSync(
		path.join(TOOLING, "node_modules/cross-spawn"),
		path.join(root, ".baseplate/tooling/node_modules/cross-spawn"),
	);
	fs.symlinkSync(PACKAGES, path.join(root, "node_modules"));
	write("bin/mise", MISE, 0o755);
	write("bin/biome", "#!/bin/sh\n", 0o755);
	write("mise.toml", "");
	write(
		".baseplate/project.json",
		'{ "language": "typescript", "start": "starter", "addOns": { "managed": "partial" } }',
	);
	write("eslint.config.mjs", CONFIG);
	write(
		"tsconfig.json",
		'{ "compilerOptions": { "strict": true, "types": [], "rootDir": "src" }, "include": ["src"] }',
	);
	write("default.project.json", '{ "tree": { "ReplicatedStorage": { "$path": "out" } } }');
	write("src/price.ts", "export const price = (): number => 1;\n");
	write("src/shop.ts", 'import { price } from "./price";\nexport const total = () => price();\n');
	spawnSync("git", ["init", "--quiet"], { cwd: root });

	const env = {
		...process.env,
		PATH: `${path.join(root, "bin")}:${process.env.PATH}`,
		BASEPLATE_EDIT_HOOK_MS: "110000",
	};
	const edit = (file: string, text: string) => {
		write(file, text);
		const payload = { cwd: root, tool_name: "Write", tool_input: { file_path: path.join(root, file) } };
		const hook = path.join(root, ".baseplate/tooling/hooks/edited.ts");
		return spawnSync(process.execPath, [hook, "claude", "codex"], {
			cwd: root,
			env,
			input: JSON.stringify(payload),
			encoding: "utf8",
		}).stdout;
	};
	const server = () => {
		const { ino, ctimeMs } = fs.statSync(socketPath(root));
		return `${ino} ${ctimeMs}`;
	};

	assert.equal(edit("src/shop.ts", 'import { price } from "./price";\nexport const total = () => price() * 2;\n'), "");
	const first = server();
	assert.equal(edit("src/price.ts", "export const price = (): any => 1;\n"), "");
	assert.equal(server(), first, "after an edit to another file");
	assert.match(
		edit("src/shop.ts", 'import { price } from "./price";\nexport const total = () => price();\n'),
		/src\/shop\.ts:2 @typescript-eslint\/no-unsafe-return/,
	);
	assert.equal(server(), first, "after an edit to the first file again");

	write("eslint.config.mjs", `${CONFIG}// changed\n`);
	assert.deepEqual(await ask(root, ["src/shop.ts"]), { stale: true });
});

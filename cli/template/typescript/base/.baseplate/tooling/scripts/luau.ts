import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import spawn from "cross-spawn";
import { placeDirs, writeSourcemap } from "./luau-sourcemap.ts";

export function luauFolders(root: string, names: string[]): string[] {
	const places = ["", ...(fs.existsSync(path.join(root, "projects")) ? subfolders(path.join(root, "projects")) : [])];
	const found: string[] = [];
	for (const place of places) {
		for (const name of names) {
			const folder = path.join(place === "" ? "" : path.join("projects", place), name);
			const full = path.join(root, folder);
			if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) continue;
			const files = fs.readdirSync(full, { recursive: true, encoding: "utf8" });
			if (files.some((file) => /\.luau$/.test(file))) found.push(folder);
		}
	}
	return found;
}

const subfolders = (dir: string) =>
	fs
		.readdirSync(dir, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => entry.name);

function exec(command: string, args: string[]) {
	const run = spawn.sync(command, args, { stdio: "inherit" });
	if (run.error) {
		console.error(`${command}: ${run.error.message}`);
		process.exit(1);
	}
	process.exit(run.status ?? 1);
}

async function definitions(version: string) {
	const file = path.join(".luau-lsp", "globalTypes.d.luau");
	const stamp = path.join(".luau-lsp", "version");
	if (fs.existsSync(file) && fs.existsSync(stamp) && fs.readFileSync(stamp, "utf8") === version) return file;
	const url = `https://raw.githubusercontent.com/JohnnyMorganz/luau-lsp/${version}/scripts/globalTypes.None.d.luau`;
	const response = await fetch(url);
	if (!response.ok) {
		console.error(`Couldn't fetch Roblox's types for luau-lsp ${version} (${response.status}): ${url}`);
		process.exit(1);
	}
	fs.mkdirSync(".luau-lsp", { recursive: true });
	fs.writeFileSync(file, await response.text());
	fs.writeFileSync(stamp, version);
	return file;
}

// Lune's types, for the tooling's Lune scripts: .baseplate/tooling/scripts/.luaurc aliases @lune here.
// `lune setup` writes them to ~/.lune/.typedefs/<version>/, and an alias into the .luaurc where it
// runs, so it runs in an empty folder.
function luneTypes() {
	const folder = path.join(".luau-lsp", "lune");
	const probe = spawn.sync("lune", ["--version"], { encoding: "utf8" });
	const version = probe.stdout?.trim().replace(/^.*?(\d+\.\d+\.\d+).*$/s, "$1") ?? "";
	const stamp = path.join(folder, "version");
	if (version === "" || (fs.existsSync(stamp) && fs.readFileSync(stamp, "utf8") === version)) return;
	const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "lune-setup-"));
	spawn.sync("lune", ["setup"], { cwd: scratch, stdio: "ignore" });
	fs.rmSync(scratch, { recursive: true, force: true });
	fs.rmSync(folder, { recursive: true, force: true });
	fs.cpSync(path.join(os.homedir(), ".lune", ".typedefs", version), folder, { recursive: true });
	fs.writeFileSync(stamp, version);
}

if (import.meta.main) {
	const ROOT = process.cwd();
	const [tool, flag] = process.argv.slice(2);
	if (tool === "stylua" || tool === "selene") {
		const folders = luauFolders(ROOT, ["src", "tests"]);
		if (folders.length === 0) process.exit(0);
		if (tool === "selene" && !fs.existsSync("roblox.yml"))
			spawn.sync("selene", ["generate-roblox-std"], { stdio: "ignore" });
		if (tool === "selene") exec("selene", folders);
		exec("stylua", flag === "--fix" ? folders : ["--check", ...folders]);
	} else if (tool === "analyze") {
		// Each place with its own sourcemap (luau-sourcemap.ts), and the editor's luau-lsp settings, so the
		// check and the editor agree. With --tooling, the tooling's Luau instead (its Lune scripts and the
		// test harness), typed against the first place.
		const scripts = path.join(".baseplate", "tooling", "scripts");
		const toolingFiles = fs
			.readdirSync(scripts, { recursive: true, encoding: "utf8" })
			.filter((file) => file.endsWith(".luau"))
			.map((file) => path.join(scripts, file));
		const runs = placeDirs(ROOT)
			.map((dir) => {
				const place = path.relative(ROOT, dir);
				const names = place === "" ? ["src", "tests"] : [`${place}/src`, `${place}/tests`, "projects/common/src"];
				const files =
					flag === "--tooling"
						? toolingFiles
						: names.filter((name) => {
								const full = path.join(ROOT, name);
								return (
									fs.existsSync(full) &&
									fs.readdirSync(full, { recursive: true, encoding: "utf8" }).some((file) => /\.luau$/.test(file))
								);
							});
				return { dir, files };
			})
			.filter(({ files }) => files.length > 0)
			.slice(0, flag === "--tooling" ? 1 : undefined);
		if (runs.length === 0) process.exit(0);
		if (flag === "--tooling") luneTypes();
		const probe = spawn.sync("luau-lsp", ["--version"], { encoding: "utf8" });
		const version = probe.stdout?.trim().replace(/^.*?(\d+\.\d+\.\d+).*$/s, "$1") ?? "";
		if (probe.error || version === "") {
			console.error("luau-lsp isn't installed: run `mise install`.");
			process.exit(1);
		}
		const types = await definitions(version);
		const problems = new Set<string>();
		let status = 0;
		for (const { dir, files } of runs) {
			const sourcemap = path.join(dir, "sourcemap.json");
			const problem = writeSourcemap(dir, sourcemap);
			if (problem !== undefined) {
				console.error(problem);
				process.exit(1);
			}
			const run = spawn.sync(
				"luau-lsp",
				[
					"analyze",
					"--flag:LuauSolverV2=true",
					"--platform=roblox",
					`--settings=${path.join(".vscode", "settings.json")}`,
					`--sourcemap=${sourcemap}`,
					`--definitions=@roblox=${types}`,
					"--base-luaurc=.luaurc",
					...files,
				],
				{ encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
			);
			// luau-lsp also logs what it loads; only the problems matter. It exits 0 when it can't read a file.
			// The sourcemap's paths are absolute, so luau-lsp names files by them: shorten them to the root's.
			for (const line of `${run.stdout}${run.stderr}`.split(/\r?\n/))
				if (line.trim() !== "" && !/^\[(INFO|WARN)\]/.test(line))
					problems.add(line.replace(`${path.resolve(ROOT)}${path.sep}`, ""));
			if (run.status !== 0) status = run.status ?? 1;
		}
		for (const problem of problems) console.log(problem);
		process.exit(problems.size > 0 ? 1 : status);
	} else {
		console.error("usage: node .baseplate/tooling/scripts/luau.ts stylua [--fix] | selene | analyze [--tooling]");
		process.exit(2);
	}
}

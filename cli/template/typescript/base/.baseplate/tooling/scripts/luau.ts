import fs from "node:fs";
import path from "node:path";
import spawn from "cross-spawn";
import { gameModel } from "../hooks/game.ts";
import { placeDirs, writeSourcemap } from "./luau-sourcemap.ts";
import { luneTypes, ROBLOX_TYPES, robloxTypes, seleneLibrary } from "./luau-types.ts";

/** Of these folders (from the game's root), the ones that hold a .luau file, and not the compiler's output. */
export function luauFolders(root: string, folders: string[]): string[] {
	return folders.filter((folder) => {
		const full = path.join(root, folder);
		if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) return false;
		return fs.readdirSync(full, { recursive: true, encoding: "utf8" }).some((file) => /\.luau$/.test(file));
	});
}

/**
 * Of these folders, which the model gives with `/` on every platform, the ones that belong to the place
 * in `dir`: the root place has all of them; another has its own and the shared code's under projects/common.
 */
export function placeFolders(root: string, dir: string, folders: string[], api: typeof path = path): string[] {
	const place = api.relative(root, dir).split(api.sep).join("/");
	return folders.filter(
		(folder) => place === "" || folder.startsWith(`${place}/`) || folder.startsWith("projects/common/"),
	);
}

function exec(command: string, args: string[]) {
	const run = spawn.sync(command, args, { stdio: "inherit" });
	if (run.error) {
		console.error(`${command}: ${run.error.message}`);
		process.exit(1);
	}
	process.exit(run.status ?? 1);
}

if (import.meta.main) {
	const ROOT = process.cwd();
	const [tool, flag] = process.argv.slice(2);
	if (tool === "stylua" || tool === "selene") {
		const model = gameModel(ROOT);
		const folders = luauFolders(ROOT, [...model.roots, ...model.tests]);
		if (folders.length === 0) process.exit(0);
		if (tool === "selene") {
			seleneLibrary();
			exec("selene", folders);
		}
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
		const model = gameModel(ROOT);
		const runs = placeDirs(ROOT)
			.map((dir) => {
				const names = placeFolders(ROOT, dir, [...model.roots, ...model.tests]);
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
		const problem = (flag === "--tooling" ? luneTypes() : undefined) ?? (await robloxTypes());
		if (problem !== undefined) {
			console.error(problem);
			process.exit(1);
		}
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
					`--definitions=@roblox=${ROBLOX_TYPES}`,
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

// Temporary: which ways of running luau-lsp work from a folder with letters outside ASCII on Windows.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const base = "C:\\Users\\Public\\Ünï code 日本";
fs.mkdirSync(path.join(base, "src"), { recursive: true });
fs.writeFileSync(path.join(base, "src", "a.luau"), "--!strict\nlocal total: string = 2\nreturn total\n");
fs.writeFileSync(
	path.join(base, "src", "b.luau"),
	'--!strict\nlocal a = require("./a")\nlocal n: boolean = a\nreturn n\n',
);
fs.writeFileSync(path.join(base, ".luaurc"), '{ "languageMode": "strict" }\n');
fs.writeFileSync(
	path.join(base, "sourcemap.json"),
	JSON.stringify({
		name: "game",
		className: "DataModel",
		children: [
			{
				name: "ReplicatedStorage",
				className: "ReplicatedStorage",
				children: [
					{ name: "a", className: "ModuleScript", filePaths: ["src/a.luau"] },
					{ name: "b", className: "ModuleScript", filePaths: ["src/b.luau"] },
				],
			},
		],
	}),
);
const link = path.join(process.env.ProgramData ?? "C:\\ProgramData", "baseplate-try");
fs.rmSync(link, { force: true, recursive: true });
fs.symlinkSync(base, link, "junction");

const exe = spawnSync("mise", ["which", "luau-lsp"], { cwd: process.argv[2], encoding: "utf8" }).stdout.trim();
console.log(exe, spawnSync(exe, ["--version"], { encoding: "utf8" }).stdout);
const run = (title: string, args: string[], cwd: string, command = exe) => {
	const ran = spawnSync(command, args, { cwd, encoding: "utf8" });
	console.log(`== ${title}: ${ran.status} ${ran.error?.message ?? ""}\n${ran.stdout}${ran.stderr}`);
};
const args = ["analyze", "--platform=roblox", "--sourcemap=sourcemap.json", "--base-luaurc=.luaurc"];
run("real folder, relative", [...args, "src"], base);
run("real folder, absolute", [...args, path.join(base, "src")], base);
run("link, relative", [...args, "src"], link);
run("link, absolute", [...args, path.join(link, "src")], link);
run("ascii folder, link paths", [...args.slice(0, 2), `--sourcemap=${link}\\sourcemap.json`, path.join(link, "src")], "C:\\");
run("code page", ["/d", "/c", "chcp 65001 && ", exe, ...args, "src"], base, "cmd.exe");
fs.copyFileSync(exe, path.join(base, "luau-lsp.exe"));
fs.writeFileSync(
	path.join(base, "luau-lsp.exe.manifest"),
	'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><assembly manifestVersion="1.0" xmlns="urn:schemas-microsoft-com:asm.v1"><application><windowsSettings><activeCodePage xmlns="http://schemas.microsoft.com/SMI/2019/WindowsSettings">UTF-8</activeCodePage></windowsSettings></application></assembly>\n',
);
run("manifest", [...args, "src"], base, path.join(base, "luau-lsp.exe"));
const latin = "C:\\Users\\Public\\Jürgen";
fs.rmSync(latin, { force: true, recursive: true });
fs.cpSync(base, latin, { recursive: true });
run("a letter in the code page", [...args, "src"], latin);

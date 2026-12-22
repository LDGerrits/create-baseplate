// Temporary: which ways of starting a hook in PowerShell hand it the payload.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "try-ps-"));
fs.writeFileSync(path.join(dir, "echo.mjs"), 'import fs from "node:fs"; console.log("got", fs.readFileSync(0, "utf8").length);');
fs.writeFileSync(path.join(dir, "direct.cmd"), `@"${process.execPath}" "%~dp0echo.mjs"\r\n`);
fs.writeFileSync(path.join(dir, "inner.ps1"), "$b = New-Object System.IO.MemoryStream; [Console]::OpenStandardInput().CopyTo($b); \"got $($b.Length)\"\r\n");
fs.writeFileSync(path.join(dir, "shim.cmd"), '@powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0inner.ps1"\r\n');
const input = JSON.stringify({ tool_name: "Bash", tool_input: { command: "mise run publish" } });
fs.writeFileSync(path.join(dir, "in.json"), input);
for (const shell of ["powershell.exe", "pwsh.exe"])
	for (const flags of [["-NoProfile"], ["-NoProfile", "-NonInteractive"], []])
		for (const command of ["./direct.cmd", "./shim"]) {
			const ran = spawnSync(shell, [...flags, "-Command", command], { cwd: dir, input, encoding: "utf8" });
			console.log(shell, flags.join(" "), command, "node pipe:", ran.stdout.trim(), ran.stderr.trim().slice(0, 200));
			const bash = spawnSync("bash", ["-c", `cat in.json | ${shell} ${flags.join(" ")} -Command "${command}"`], { cwd: dir, encoding: "utf8" });
			console.log(shell, flags.join(" "), command, "bash pipe:", bash.stdout.trim(), bash.stderr.trim().slice(0, 200));
		}

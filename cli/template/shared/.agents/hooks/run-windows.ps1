# The Windows twin of run, which run.cmd starts: a hook command such as
# `.agents/hooks/run guard.ts cursor` runs run in sh, and run.cmd in PowerShell.
# It runs from the project folder whichever folder the tool started it in, and finds mise on the
# PATH or where mise's Windows installers put it, which apps started before the install may not have
# on their PATH. Without mise, or when the hook itself fails, it lets the agent carry on rather than
# blocking every command, except the guard: it still blocks Studio's live tools and publishing,
# which nothing else stops.
# It uses .NET where a cmdlet would do: the first cmdlet from a module makes Windows PowerShell read every
# module on the machine, which takes many seconds until it has cached them.
$ErrorActionPreference = 'Stop'
$hook, $format, $null = $args

# The payload's bytes as they came, which PowerShell's own pipe would re-encode (Windows PowerShell
# 5.1 sends native commands ASCII, which turns every other character into ?).
$buffer = [IO.MemoryStream]::new()
[Console]::OpenStandardInput().CopyTo($buffer)
$bytes = $buffer.ToArray()
$text = [Text.Encoding]::UTF8.GetString($bytes)

function Failed {
	if ($hook -ne 'guard.ts') { exit 0 }
	# Only the tool's name and its command, which Copilot sends inside a JSON string.
	if ($text -notmatch '"(tool_name|toolName)" *: *"[^"]*(open_cloud_invoke|execute_luau|create_skill|edit_skill)"|command\\?" *: *\\?"[^"\\]*(mise[^"\\]* +publish|publish\.ts|rojo +upload)') { exit 0 }
	$reason = 'The guard could not run (is mise installed?), so this call is blocked: it can act on the live game. Tell the user.'
	$out = switch ($format) {
		'cursor' { "{`"permission`":`"deny`",`"agent_message`":`"$reason`",`"user_message`":`"$reason`"}" }
		'copilot' { "{`"permissionDecision`":`"deny`",`"permissionDecisionReason`":`"$reason`"}" }
		'gemini' { "{`"decision`":`"deny`",`"reason`":`"$reason`"}" }
		default { "{`"hookSpecificOutput`":{`"hookEventName`":`"PreToolUse`",`"permissionDecision`":`"deny`",`"permissionDecisionReason`":`"$reason`"}}" }
	}
	[Console]::Out.Write("$out`n")
	exit 0
}

# Starts a program with the payload on its stdin, byte for byte, and its output going straight to the
# tool; returns its exit code.
function Start-WithPayload([string]$program, [string]$arguments) {
	$start = [Diagnostics.ProcessStartInfo]::new($program, $arguments)
	$start.WorkingDirectory = $root
	$start.UseShellExecute = $false
	$start.RedirectStandardInput = $true
	# In a UTF-8 console .NET starts what it sends with a byte-order mark, which JSON may not have.
	if ([Console]::InputEncoding.CodePage -eq 65001) { [Console]::InputEncoding = [Text.UTF8Encoding]::new($false) }
	$process = [Diagnostics.Process]::Start($start)
	$process.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length)
	$process.StandardInput.Close()
	$process.WaitForExit()
	$process.ExitCode
}

# Cursor and Copilot also run Claude Code's hooks (.claude/settings.json) besides their own: see run.
$foreign = $format -eq 'claude' -and $text -match '"(cursor_version|loop_count|toolArgs|timestamp)" *:'

try {
	if ("$args" -notmatch '^[\w. -]+$') { Failed }
	$root = [IO.Path]::GetFullPath("$PSScriptRoot\..\..")
	$dirs = @($env:PATH -split ';' -ne '')
	# mise's install script, WinGet, Scoop and Chocolatey.
	$installed = @(
		"$env:USERPROFILE\.local\bin",
		"$env:LOCALAPPDATA\Microsoft\WinGet\Links",
		"$(if ($env:SCOOP) { $env:SCOOP } else { "$env:USERPROFILE\scoop" })\shims",
		"$env:ProgramData\chocolatey\bin"
	)
	$mise = @($dirs + $installed | ForEach-Object { "$_\mise.exe", "$_\mise.cmd" } | Where-Object { [IO.File]::Exists($_) })[0]
	# The hooks start mise's tools, and mise itself, by name.
	if ($mise) { $dirs += [IO.Path]::GetDirectoryName($mise) }
	# A Rokit, Aftman or Foreman shim answers for any tool name: see run.
	$shims = '[\\/]\.(rokit|aftman|foreman)[\\/]bin[\\/]?$'
	$env:PATH = (@($dirs -notmatch $shims) + @($dirs -match $shims)) -join ';'

	# The guard and the edit hook start the pinned Node themselves: see run.
	if (-not $foreign -and $hook -match '^(guard|edited)\.ts$' -and [IO.File]::ReadAllText("$root\mise.toml") -match '(?m)^node = "(.+)"') {
		$data = if ($env:MISE_DATA_DIR) { $env:MISE_DATA_DIR } else { "$env:LOCALAPPDATA\mise" }
		$node = "$data\installs\node\$($Matches[1])\node.exe"
	}
	if ($node -and [IO.File]::Exists($node)) {
		$env:NODE_COMPILE_CACHE = '.baseplate/tooling/node_modules/.cache/node-compile-cache'
		$code = Start-WithPayload $node ".baseplate/tooling/hooks/$args"
	} else {
		if (-not $mise) { Failed }
		if ($foreign) {
			$check = "const p = JSON.parse(require('fs').readFileSync(0, 'utf8')); process.exit(['cursor_version', 'loop_count', 'toolArgs', 'timestamp'].some((k) => k in p) ? 0 : 1)"
			if ((Start-WithPayload $mise "exec --quiet -- node -e `"$check`"") -eq 0) { exit 0 }
		}
		$code = Start-WithPayload $mise "exec --quiet -- node .baseplate/tooling/hooks/$args"
	}
} catch {
	Failed
}
if ($code -ne 0) { Failed }
exit 0

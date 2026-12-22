# The Windows twin of run, which run.cmd starts: a hook command such as
# `.agents/hooks/run guard.ts cursor` runs run in sh, and run.cmd in PowerShell.
# It runs from the project folder whichever folder the tool started it in, and finds mise on the
# PATH or where mise's Windows installers put it, which apps started before the install may not have
# on their PATH. Without mise, or when the hook itself fails, it lets the agent carry on rather than
# blocking every command, except the guard: it still blocks Studio's live tools and publishing,
# which nothing else stops.
$ErrorActionPreference = 'Stop'
$hook = $args[0]
$rest = @($args | Select-Object -Skip 1)
$format = $rest | Select-Object -First 1

# The payload's bytes as they came, which PowerShell's own pipe would re-encode (Windows PowerShell
# 5.1 sends native commands ASCII, which turns every other character into ?).
$buffer = New-Object System.IO.MemoryStream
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

# Starts mise with the payload on its stdin, byte for byte, and its output going straight to the
# tool; returns its exit code.
function Mise([string]$arguments) {
	$start = New-Object System.Diagnostics.ProcessStartInfo
	$start.FileName = $mise
	$start.Arguments = $arguments
	$start.WorkingDirectory = $root
	$start.UseShellExecute = $false
	$start.RedirectStandardInput = $true
	# In a UTF-8 console .NET starts what it sends with a byte-order mark, which JSON may not have.
	if ([Console]::InputEncoding.CodePage -eq 65001) { [Console]::InputEncoding = New-Object Text.UTF8Encoding $false }
	$process = [Diagnostics.Process]::Start($start)
	$process.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length)
	$process.StandardInput.Close()
	$process.WaitForExit()
	$process.ExitCode
}

# Cursor and Copilot also run Claude Code's hooks (.claude/settings.json) besides their own: see run.
$foreign = $format -eq 'claude' -and $text -match '"(cursor_version|loop_count|toolArgs|timestamp)" *:'

try {
	if ($hook -notmatch '^[\w.-]+$' -or ($rest | Where-Object { $_ -notmatch '^[\w.-]+$' })) { Failed }
	$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
	$found = Get-Command mise -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
	if ($found) {
		$mise = $found.Source
	} else {
		# mise's install script, WinGet, Scoop and Chocolatey.
		$mise = @(
			"$env:USERPROFILE\.local\bin\mise.exe",
			"$env:LOCALAPPDATA\Microsoft\WinGet\Links\mise.exe",
			"$(if ($env:SCOOP) { $env:SCOOP } else { "$env:USERPROFILE\scoop" })\shims\mise.exe",
			"$env:ProgramData\chocolatey\bin\mise.exe"
		) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
		if (-not $mise) { Failed }
		# The hooks start mise's tools, and mise itself, by name.
		$env:PATH = "$env:PATH;$(Split-Path $mise)"
	}
	# A Rokit, Aftman or Foreman shim answers for any tool name: see run.
	$dirs = $env:PATH -split ';' | Where-Object { $_ }
	$shims = $dirs | Where-Object { $_ -match '[\\/]\.(rokit|aftman|foreman)[\\/]bin[\\/]?$' }
	$env:PATH = (@($dirs | Where-Object { $shims -notcontains $_ }) + @($shims)) -join ';'

	if ($foreign) {
		$check = "const p = JSON.parse(require('fs').readFileSync(0, 'utf8')); process.exit(['cursor_version', 'loop_count', 'toolArgs', 'timestamp'].some((k) => k in p) ? 0 : 1)"
		if ((Mise "exec --quiet -- node -e `"$check`"") -eq 0) { exit 0 }
	}
	$code = Mise "exec --quiet -- node .baseplate/tooling/hooks/$hook $($rest -join ' ')"
} catch {
	Failed
}
if ($code -ne 0) { Failed }
exit 0

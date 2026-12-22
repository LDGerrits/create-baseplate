# Temporary: what the guard answers through PowerShell. Run in a template base.
echo '{"tool_name":"Bash","tool_input":{"command":"mise run publish"}}' > ../publish.json
powershell.exe -NoProfile -Command '"CP in $([Console]::InputEncoding.CodePage) out $([Console]::OutputEncoding.CodePage)"'
node -e 'console.log(require("child_process").spawnSync("powershell.exe",["-NoProfile","-Command","[Console]::InputEncoding.CodePage"],{encoding:"utf8"}).stdout)'
for hook in "guard.ts cursor" "guard.ts claude"; do
	echo "== bash: $hook"
	cat ../publish.json | powershell.exe -NoProfile -Command ".agents/hooks/run $hook"
	for before in "" "chcp 65001 > \$null; " "chcp 437 > \$null; "; do
		echo "== node, $before: $hook"
		node -e 'const r=require("child_process").spawnSync("powershell.exe",["-NoProfile","-Command",process.argv[1]],{input:require("fs").readFileSync("../publish.json")});console.log(r.stdout+""+r.stderr)' "$before.agents/hooks/run $hook"
	done
	echo "== sh: $hook"
	cat ../publish.json | sh .agents/hooks/run $hook
done

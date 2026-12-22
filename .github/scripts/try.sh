#!/bin/bash
# Temporary.
language=$1
cli=$PWD/cli/dist/index.js
if [ -d ~/create-baseplate/cli ]; then
	cli=~/create-baseplate/cli/dist/index.js
	export PATH="$HOME/.local/bin:$PATH"
	cd ~/create-baseplate
	mise trust --quiet
	eval "$(mise env -s bash)"
fi
step() { echo "::group::$*"; "$@"; local code=$?; echo "::endgroup::"; echo "[$code] $*"; }
root="${2:-$HOME/Ünï code games}"
mkdir -p "$root"
cd "$root"
step node "$cli" "coin rush" --language "$language" --agents all --json
step node "$cli" "coin-rush" --language "$language" --agents all --json
cd "coin-rush" || exit 1
step mise run check
step mise run play
step mise run play "wait 1" "key W 1" "server return #game.Players:GetPlayers()"
ls -la build/play
step mise run ui
if [ "$language" = typescript ]; then ext=tsx; else ext=luau; fi
story=$(find src -name "*.story.$ext" | head -1)
echo "story: $story"
if [ -n "$story" ]; then
	step mise run ui --story "$story"
	step mise run ui --story "./$story"
	if command -v cygpath > /dev/null; then
		step mise run ui --story "${story//\//\\}"
		step mise run where "${story//\//\\}"
	fi
	step mise run where "$story"
fi
step mise run test
step mise run render
step mise run cost
step mise run build
step mise run doc testing
step mise run where src
step mise run doctor
step mise run doctor --json
step mise run save
step git status --short
echo '{"tool_name":"Bash","tool_input":{"command":"mise run publish"}}' > "$root/publish.json"
echo '{"tool_name":"Bash","tool_input":{"command":"ls"}}' > "$root/ls.json"
for file in publish ls; do
	step sh .agents/hooks/run guard.ts claude < "$root/$file.json"
	step mise run hook guard.ts claude < "$root/$file.json"
	if command -v powershell.exe > /dev/null; then
		step powershell.exe -NoProfile -Command ".agents/hooks/run guard.ts cursor" < "$root/$file.json"
	fi
done
if [ "$language" = typescript ]; then
	source=src/features/try/shared/try.ts
	mkdir -p "$(dirname "$source")"
	printf 'let total = 2;\nexport const sum: string = total;\n' > "$source"
else
	source=$(find src -name '*.luau' | head -1)
	source=$(dirname "$source")/Try.luau
	printf -- '--!strict\nlocal total: string = 2\nreturn total\n' > "$source"
fi
full=$PWD/$source
if command -v cygpath > /dev/null; then full=$(cygpath -m "$full"); fi
printf '{"tool_name":"Write","tool_input":{"file_path":"%s"},"cwd":"%s"}' "$full" "$(dirname "$full")" > "$root/edit.json"
cat "$root/edit.json"
step sh .agents/hooks/run edited.ts claude < "$root/edit.json"
step mise run hook edited.ts claude codex < "$root/edit.json"
echo '{"hook_event_name":"Stop","stop_hook_active":false}' > "$root/stop.json"
step sh .agents/hooks/run check.ts claude < "$root/stop.json"
git add -A
step git commit -m "A broken file"
rm "$source"
git add -A
echo "" >> README.md
git add -A
step git commit -m "A good change"
git log --oneline
exit 0

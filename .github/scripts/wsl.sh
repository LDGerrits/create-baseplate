#!/bin/bash
# Runs a batch of games ($GAMES) in WSL, set up as a person sets it up: mise from its installer and
# everything on the Linux file system. Run it from the checkout, on the Windows drive.
set -euo pipefail
sudo apt-get update -q
sudo apt-get install -y -q --no-install-recommends ca-certificates curl git
sh cli/template/shared/.baseplate/tooling/scripts/mesa.sh install
curl -fsSL https://mise.run | MISE_VERSION=v2026.12.14 sh
export PATH="$HOME/.local/bin:$PATH"

git config --global --add safe.directory '*'
git clone --quiet --depth 1 "file://$PWD" ~/create-baseplate
cd ~/create-baseplate
mise trust --quiet
mise install
eval "$(mise env -s bash)"
pnpm install --frozen-lockfile
pnpm --filter create-baseplate pack --pack-destination ~
npm install --no-audit --no-fund --prefix ~/cli ~/create-baseplate-*.tgz
CLI=~/cli/node_modules/create-baseplate/dist/index.js GAMES_DIR=~/games node .github/scripts/run-games.ts check

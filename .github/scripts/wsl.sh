#!/usr/bin/env bash
# Runs a batch of games ($GAMES) in WSL on what a new Ubuntu there needs, from a checkout on the
# Windows drive. The games and the CLI are on the Linux file system, as a person's would be.
set -euo pipefail

sudo apt-get update -q
sudo apt-get install -y -q --no-install-recommends ca-certificates curl git
sh cli/template/shared/.baseplate/tooling/scripts/mesa.sh install
version=$(bash cli/template/luau/base/.agents/hooks/cloud-setup.sh --pin)
curl -fsSL https://mise.run | MISE_VERSION="v${version#version=}" sh
export PATH="$HOME/.local/bin:$PATH"

# The checkout's files belong to another user here, which git refuses to read.
git config --global --add safe.directory '*'
git clone --quiet --depth 1 "file://$PWD" ~/create-baseplate
cd ~/create-baseplate
mise trust --quiet
mise install
eval "$(mise env -s bash)"
pnpm install --frozen-lockfile
pnpm --filter create-baseplate pack --pack-destination ~ >/dev/null
npm install --no-audit --no-fund --prefix ~/cli ~/create-baseplate-*.tgz
CLI=~/cli/node_modules/create-baseplate/dist/index.js GAMES_DIR=~/games node .github/scripts/run-games.ts check

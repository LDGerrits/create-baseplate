# my-game

A Roblox game in roblox-ts, started empty and set up for coding agents: Rojo syncs the compiled code into Studio, and one command checks it. Works with Claude Code, Codex, Cursor, GitHub Copilot and Gemini CLI.

## Start here

1. Install [mise](https://mise.jdx.dev/getting-started.html) once, then `mise install` and `mise run install` in this folder if `create-baseplate` didn't.
2. Run `mise run dev`, open your place in Studio, press Connect in Rojo's plugin, and press Play: the output shows a greeting from the server and the client.
3. Ask your coding agent for a first change, in your own words. `AGENTS.md` is what it reads; the rest of this file is for you.

## Commands

```sh
mise tasks         # the tasks, with what each does
mise run check     # formats, compiles, lints and builds the place; should pass
mise run dev       # compile on save and serve the code to Studio
mise run doctor    # something not working? says what is missing and how to fix it
```

The commit hook runs the check on exactly what you commit. `mise.lock` lists linux-x64, macos-arm64 and windows-x64.

## Layout

```
src/server/            out/server, ServerScriptService.server: runs on the server
src/client/            out/client, StarterPlayerScripts.client: runs on each player's device
src/shared/            out/shared, ReplicatedStorage.shared: both
default.project.json   maps the compiled folders into the game; edit it by hand to add one
```

Studio keeps the place and its map; Rojo syncs only the code. `mise run doc` lists Baseplate's docs for this version, offline.

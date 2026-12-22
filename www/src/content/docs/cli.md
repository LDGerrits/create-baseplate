---
title: The CLI
description: Every command and flag of create-baseplate.
---

```sh
npm create baseplate
npx create-baseplate [dir] [flags]
pnpm create baseplate [dir] [flags]
```

`npm create` takes flags as its own, so give them with `npx`: `npx create-baseplate my-game --yes`. It needs Node 22.12 or later.

## Creating a game

| Flag | What |
| --- | --- |
| `[dir]` | The folder to create. Its name becomes the game's name. |
| `--language <language>` | `luau` (default) or `typescript` (roblox-ts). |
| `--start <kind>` | `starter` (default), the starter game, or `empty`, a project with only the agent setup. |
| `--places <layout>` | `single` (default) or `multi`, a lobby and a game sharing code. |
| `--managed <mode>` | `full` (default), the map in files, or `partial`, the map in Studio. Not asked. |
| `--agents <list>` | The agents to set up for: `claude`, `codex`, `cursor`, `copilot`, `gemini` or `all`. By default, the ones installed, or all when none is. |
| `-y, --yes` | Take the defaults instead of asking. |
| `--json` | Print one JSON result, for agents and scripts. Implies `--yes`. |
| `--name <name>` | The game's name, when the folder's name can't be it. |
| `--no-git` | Don't make a git repository. |
| `--no-install` | Don't install the tools and packages. |

An empty project takes neither `--places multi` nor `--managed full`.

With `--json`, it prints its version, the game's folder, what it did, and the next steps:

```json
{ "ok": true, "version": "1.2.3", "dir": "/path/to/my-game", "committed": true, "nextSteps": ["cd my-game", "mise run play --window", "mise run dev"] }
```

`"installed": false` with `"ok": true` means the tools aren't there yet, because mise is missing (`warnings` says so) or you passed `--no-install`. The next steps finish the game.

On failure it prints `{ "ok": false, "error": "..." }` and exits with 1. If the game's files are there by then, as after a failed install, a failed first commit or a Ctrl-C, it adds `"created": true` and the next steps. Ctrl-C exits with 130.

## Other commands

Run these in the game's folder as `npx create-baseplate <command>`. In a game, `mise run upgrade` runs the latest `upgrade` for you, and `mise run doctor` checks the game.

| Command | What |
| --- | --- |
| `setup` | Finishes a game whose tools aren't installed, such as a fresh clone, whether create-baseplate made it or adopted it. |
| `adopt` | Adds Baseplate to a game you already have ([Add it to your game](/adopt/)). Takes `--tools-only`, `--agents`, `--place <file>` for a folder with several saved places, `--no-install` and `--json`. |
| `upgrade` | Moves the game to the latest Baseplate, then installs and checks ([Keeping it up to date](/updating/)). |
| `sync` | Only the merge of `upgrade`, for the version you run. `--check` changes nothing and exits with 1 if anything would change. |
| `doc [topic]` | Prints these docs, for that version. In a game, `mise run doc` reads its own copy, offline. |
| `doctor` | Checks this machine and the game, and prints the fix for each problem. `--json` for agents. |

# create-baseplate

Sets up a Roblox game for coding agents, in Luau or roblox-ts: a new one, or the one you have.

```sh
npm create baseplate
```

It asks a few questions, installs every tool with [mise](https://mise.jdx.dev) and makes the first commit. Run it in the folder of a game you already have to add Baseplate to it. Without a terminal, as when an agent runs it, it asks nothing and takes the defaults.

`npm create` takes flags as its own, so give them with `npx`: `npx create-baseplate my-game --yes`. It needs Node 22.12 or later.

| Flag | What |
| --- | --- |
| `[dir]` | The folder to create. Its name becomes the game's name. |
| `--language <language>` | `luau` (default) or `typescript` (roblox-ts). |
| `--start <kind>` | `starter` (default), the starter game, or `empty`, a project with only the agent setup. |
| `--places <layout>` | `single` (default) or `multi`, a lobby and a game sharing code. |
| `--managed <mode>` | `full` (default), the map in files, or `partial`, the map in Studio. Not asked. |
| `--agents <list>` | The agents to set up for: `claude`, `codex`, `cursor`, `copilot`, `gemini` or `all`. By default, the ones installed. |
| `-y, --yes` | Take the defaults instead of asking. |
| `--json` | Print one JSON result, for agents and scripts. Implies `--yes`. |
| `--name <name>` | The game's name, when the folder's name can't be it. |
| `--no-git` | Don't make a git repository. |
| `--no-install` | Don't install the tools and packages. |

An empty project takes neither `--places multi` nor `--managed full`.

In a game, `mise run upgrade` moves it to the latest release, and `mise run doctor` checks the machine and the game. The [docs](https://create-baseplate.vercel.app/cli/) list every command.

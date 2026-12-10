# create-baseplate

Creates a Roblox game, in roblox-ts or Luau, set up for coding agents.

```sh
pnpm create baseplate my-game
npm create baseplate@latest my-game
```

With npm, put the flags after `--`, as in `npm create baseplate@latest my-game -- --yes`: npm reads flags before it as its own.

| Flag                   | What                                                                                         |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| `[dir]`                | The folder to create; its name names the game, made lowercase with dashes (`Coin Rush` → `coin-rush`) unless `--name` is given. Default: `my-game`. |
| `-y, --yes`            | Take the defaults for everything not given, without asking.                                  |
| `--no-git`             | Don't make the project a git repo.                                                           |
| `--no-install`         | Don't install the tools and packages (with mise).                                            |
| `--json`               | Print one JSON result on stdout, for agents and scripts. Implies `--yes`.                    |
| `--name <name>`        | The game's name, when the folder's name can't be it. Default: the folder's name.             |
| `--agents <list>` | The coding agents to set the game up for, comma-separated: `claude`, `codex`, `cursor`, `copilot`, `gemini`, or `all`. Default: the ones installed on this machine (their commands on the PATH), else all. `AGENTS.md`, the skills and the hooks serve every agent; this picks whose settings the game gets. Recorded in `package.json` as `baseplate.agents`, which `sync` follows. |
| `--language <language>` | `luau` (default): Luau with Wally, StyLua, Selene and luau-lsp; or `typescript`: roblox-ts with Flamework. Asked first; each language has its own questions. |
| `--start <kind>` | `starter` (default): the language's starter game, with its libraries, layers, tests and UI stories; or `empty`: a Rojo project in Rojo's standard layout (`src/server`, `src/client`, `src/shared`) with only the agent kit, the check, hooks, skills and tools, and no libraries, tests or world. Asked after the language. An empty project takes none of the add-on flags below, and `--start empty --ui react` stops with a message. Recorded in `package.json` as `baseplate.start`. |
| `--ui <library>`       | UI: `vide` (Luau's default) or `react` (TypeScript's default).                               |
| `--layout <layout>`    | `rojo` (default): Rojo's standard folders, `src/server`, `src/client` and `src/shared`, with a folder per feature inside each; or `rogen`: each feature's `server`, `client` and `shared` folders together, placed by Rogen. The prompt doesn't ask it. `--places multi` always takes `rogen`; `--layout rojo` with it is refused. |
| `--places <layout>`    | `single` (default), or `multi`: a lobby and a game sharing code, each place a folder in `projects/`.     |
| `--managed <mode>`     | `full` (default): Rojo manages the whole place, code and world as files, built and published from git, so an agent can build and playtest the real map; or `partial`: Rojo manages only the code, and Studio keeps the place and its world, which works with Team Create. The prompt doesn't ask it. |
| `--state <library>`    | Client state: `reflex` (TypeScript's default; with React only), `charm` (Luau's default, and with Vide) or `none`. |
| `--data <library>`     | Player data: `profilestore` (Luau's default), `lapis` (TypeScript's default) or `none`. |
| `--components <library>` | Components: `flamework` (TypeScript only, its default), `observers` (Luau only, its default), `jecs` or `none`. |
| `--assets <tool>`      | Assets: `asphalt`, to upload images and sounds and type their IDs (the default), or `none` (the default with `--managed partial`). |
| `-V, --version`        | Print the CLI's version.                                                                     |

Without a terminal (an agent, CI) it asks nothing and takes the defaults. Installing needs [mise](https://mise.jdx.dev/getting-started.html).

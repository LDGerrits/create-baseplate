# create-baseplate

Creates a Roblox game, in roblox-ts or Luau, set up for coding agents.

```sh
pnpm create baseplate my-game
npm create baseplate@latest my-game
```

With npm, put the flags after `--`, as in `npm create baseplate@latest my-game -- --yes`: npm reads flags before it as its own.

| Flag                   | What                                                                                         |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| `[dir]`                | The folder to create; its name names the game. Default: `my-game`.                           |
| `-y, --yes`            | Take the defaults for everything not given, without asking.                                  |
| `--no-git`             | Don't make the project a git repo.                                                           |
| `--no-install`         | Don't install the tools and packages (with mise).                                            |
| `--json`               | Print one JSON result on stdout, for agents and scripts. Implies `--yes`.                    |
| `--name <name>`        | The game's name, when the folder's name can't be it. Default: the folder's name.             |
| `--language <language>` | `luau` (default): Luau with Wally, StyLua, Selene and luau-lsp; or `typescript`: roblox-ts with Flamework. Asked first; each language has its own questions. |
| `--ui <library>`       | UI: `vide` (Luau's default) or `react` (TypeScript's default).                               |
| `--places <layout>`    | `single` (default), or `multi`: a lobby and a game sharing code, each place a folder in `projects/`.     |
| `--managed <mode>`     | `full` (default): Rojo manages the whole place, code and world, built and published from git; or `partial`: only the code, and Studio keeps the place and its world. |
| `--state <library>`    | Client state: `reflex` (TypeScript only; its default), `charm` (Luau's default, and with Vide) or `none`. |
| `--data <library>`     | Player data: `profilestore` (Luau's default), `lapis` (TypeScript's default) or `none`. |
| `--entities <library>` | Entities: `components` (TypeScript only), `jecs` or `none` (default).                        |
| `--assets <tool>`      | Assets: `asphalt`, to upload images and sounds and type their IDs (the default when Rojo manages the whole place), or `none` (the default with `--managed partial`). |
| `--release <tool>`     | Release builds: `darklua`, to minify and optimize the code you publish (not with `--managed partial`), or `none` (default). Never asked: only this flag adds it. |
| `-V, --version`        | Print the CLI's version.                                                                     |

Without a terminal (an agent, CI) it asks nothing and takes the defaults. Installing needs [mise](https://mise.jdx.dev/getting-started.html).

# Baseplate

The best way to build Roblox games with AI: a new game or the one you have, in Luau or roblox-ts.

Baseplate creates a Roblox game, in TypeScript (roblox-ts) or Luau, that coding agents can work on well: one command checks everything, tests and UI run without Studio, hooks keep agents to the rules, and the world can live in files. It works with Claude Code, Codex, Cursor, Copilot and Gemini CLI.

> Not published yet.

```sh
pnpm create baseplate my-game      # asks a few questions
pnpm create baseplate my-game --yes  # takes the defaults: what agents and scripts use
```

It creates the game, makes it a git repo, and installs everything with [mise](https://mise.jdx.dev). `--json` prints one machine-readable result; `--no-git` and `--no-install` skip those steps.

The first question is the language, a fork in the road: `--language luau` (the default) makes a Luau game with Wally, StyLua, Selene and luau-lsp, `--language typescript` a roblox-ts game with Flamework. Each has its own template and the tools its developers use, and both get the same checks, hooks, tests and skills. The second is whether to start from the language's starter game or from an empty project: a Rojo project with only the agent kit (`--start empty`), which takes none of the add-on flags below. Each add-on question has a flag; the first choice listed is a Luau game's default (a TypeScript game's are React, Reflex, Lapis and Flamework), and a choice marked TS or Luau is for that language only:

| Flag         | Choices                                     |
| ------------ | ------------------------------------------- |
| `--language` | `luau`, `typescript`                        |
| `--start`    | `starter`, `empty` (no add-on flags)        |
| `--ui`       | `vide`, `react`                             |
| `--layout`   | `rojo`, `rogen`                             |
| `--places`   | `single`, `multi`                           |
| `--managed`  | `partial`, `full`                           |
| `--state`    | `charm`, `reflex`, `none`                   |
| `--data`     | `profilestore`, `lapis`, `none`             |
| `--components` | `observers` (Luau), `flamework` (TS), `jecs`, `none` |
| `--assets`   | `none`, `asphalt` (the default with `--managed full`) |

The add-ons (UI, state, data, components, assets) can change after the game is made: `mise run add -- --data lapis` in the game swaps one as if it had been created that way, keeping your changes.

## Repo

| Folder                 | What                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------- |
| `cli/`                 | `create-baseplate`: prompts or flags, copies the template                             |
| `cli/template/<language>/base/`   | A language's game template (`typescript`, `luau`): a complete project that passes its own checks |
| `cli/template/<language>/extras/` | That language's add-ons, one folder per choice: UI, places, managed, state, data, components and assets |
| `www/`                 | The docs site: Astro with Starlight, with `llms.txt` for agents                       |

## License

MIT ([LICENSE](LICENSE)). The game template, `cli/template/`, is MIT No Attribution, so a game created with Baseplate is entirely yours: no notice to keep.

# Baseplate

The best way to build Roblox games with AI: a new game or the one you have, in Luau or roblox-ts.

Baseplate creates a Roblox game, in TypeScript (roblox-ts) or Luau, that coding agents can work on well: one command checks everything, tests and UI run without Studio, hooks keep agents to the rules, and the world can live in files. It works with Claude Code, Codex, Cursor, Copilot and Gemini CLI.

> Not published yet.

```sh
npm create baseplate@latest my-game          # asks a few questions
npm create baseplate@latest my-game -- --yes  # takes the defaults: what agents and scripts use
```

It creates the game, makes it a git repo, and installs everything with [mise](https://mise.jdx.dev). `--json` prints one machine-readable result; `--no-git` and `--no-install` skip those steps.

The first question is the language, a fork in the road: `--language luau` (the default) makes a Luau game with Wally, StyLua, Selene and luau-lsp, `--language typescript` a roblox-ts game with Flamework. Each has its own template and the tools its developers use, and both get the same checks, hooks, tests and skills. The second is whether to start from the language's starter game or from an empty project: a Rojo project with only the agent kit (`--start empty`), which has no several places or map in files. The starter comes with one set of libraries, chosen for it: Vide, Charm and ProfileStore in Luau, React, Reflex and Lapis in TypeScript. There is nothing to pick; swapping one later is a change to your code. Two flags set the game's shape:

| Flag         | Choices                                     |
| ------------ | ------------------------------------------- |
| `--language` | `luau`, `typescript`                        |
| `--start`    | `starter`, `empty`          |
| `--places`   | `single`, `multi`                           |
| `--managed`  | `full`, `partial`                           |

## Repo

| Folder                 | What                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------- |
| `cli/`                 | `create-baseplate`: prompts or flags, copies the template                             |
| `cli/template/<language>/base/`   | A language's game template (`typescript`, `luau`): a complete project that passes its own checks |
| `cli/template/<language>/extras/` | That language's shape add-ons, one folder per choice: managed, and the notes places carries |
| `www/`                 | The docs site: Astro with Starlight, with `llms.txt` for agents                       |

## License

MIT ([LICENSE](LICENSE)). The game template, `cli/template/`, is MIT No Attribution, so a game created with Baseplate is entirely yours: no notice to keep.

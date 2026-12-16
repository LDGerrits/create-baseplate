# Baseplate

The best way to build Roblox games with AI.

One command sets up a new or existing Roblox game for coding agents, in Luau or roblox-ts. Your agent then tests and plays its own work without opening Studio, and finds out what it broke before you do.

> Not published to npm yet.

```sh
npm create baseplate@latest my-game
```

It asks a few questions, installs every tool and makes the first commit. Then:

```sh
cd my-game
mise run dev
```

That opens Studio on your game. Open the folder in your coding agent and ask for a feature.

## What your agent gets

- **One check.** `mise run check` runs lint, types, tests, UI pictures and a boot of the game in seconds, and says what to fix. Hooks run it for the agent, so it can't skip it.
- **A game it can play.** `mise run play` runs the game offline: the agent clicks, walks and looks at the screen. Five minutes of play take ten seconds.
- **Rules it can't break.** Hooks refuse what only you should decide, like publishing or turning a check off, and tell the agent why.
- **A working start.** The starter game comes with its libraries wired in and tested, so nothing needs deciding before the first feature. Or start from an empty project with only the agent setup.
- **The map in files.** An agent can read it, and git can diff and merge it. Or keep the map in Studio and only the code in files.
- **Kept up to date.** Every tool is pinned, and `create-baseplate upgrade` moves the game to the latest release, keeping your edits.

It works with Claude Code, Codex, Cursor, Copilot and Gemini CLI.

## Already have a game?

Run the same command in its folder: a Rojo project, or a place saved from Studio. Your code stays as it is, and the check fails only on new problems.

## Learn more

The [docs](https://create-baseplate.vercel.app) cover getting started, testing, the UI, the world, publishing and keeping a game up to date. The CLI's flags are in [`cli/README.md`](cli/README.md).

To work on Baseplate itself, read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT ([LICENSE](LICENSE)). The game template, `cli/template/`, is MIT No Attribution, so a game made with Baseplate is entirely yours, with no notice to keep.

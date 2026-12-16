<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/logo-dark.svg">
    <img src=".github/readme/logo-light.svg" width="72" height="72" alt="">
  </picture>
</p>

<h1 align="center">Baseplate</h1>

<p align="center">
  <strong>The best way to build Roblox games with AI.</strong><br>
  Every tool your agent needs, set up in one command.
</p>

<p align="center">
  <a href="https://create-baseplate.vercel.app">Website</a> ·
  <a href="https://create-baseplate.vercel.app/getting-started/">Getting started</a> ·
  <a href="https://create-baseplate.vercel.app/why/">Why Baseplate</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/demo-dark.webp">
  <img src=".github/readme/demo-light.webp" alt="A recorded session: the agent adds a shop, the check fails on a type error, it fixes it, then plays the game, opens the shop and buys a speed boost.">
</picture>

## Start

```sh
npm create baseplate@latest my-game
```

It asks a few questions, in Luau or roblox-ts, installs every tool and makes the first commit. Then `mise run dev` opens Studio on your game. Open the folder in your coding agent and ask for a feature.

Already have a game? Run the same command in its folder. Your code stays as it is, and the check fails only on new problems.

> Not published to npm yet.

## It checks its own work

Each file your agent writes is checked at once, and before it finishes, `mise run check` runs lint, types, tests, UI pictures and a boot of the game in seconds. Hooks run it for the agent, so it can't skip it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/check-dark.webp">
  <img src=".github/readme/check-light.webp" width="600" alt="mise run check fails on code that reads server data from the client, says how to fix it, and passes after the agent's fix.">
</picture>

## It plays what it built

`mise run play` runs the game offline, without Studio. Your agent clicks, walks and looks at the screen. Five minutes of play take ten seconds.

<img src=".github/readme/play.webp" alt="Four frames of a play run: the start, five coins earned, the shop open, the boost bought.">

## And the rest

- **Rules it can't break.** Hooks refuse what only you should decide, like publishing or turning a check off, and tell the agent why.
- **A working start.** The starter game comes with its libraries wired in and tested. Or start from an empty project with only the agent setup.
- **The map in files,** so an agent can read it and git can merge it. Or keep it in Studio.
- **Kept up to date.** Every tool is pinned, and `create-baseplate upgrade` moves the game to the latest release, keeping your edits.

It works with Claude Code, Codex, Cursor, Copilot and Gemini CLI.

## Learn more

The [docs](https://create-baseplate.vercel.app/getting-started/) cover testing, the UI, the world, publishing and updating. The CLI's flags are in [`cli/README.md`](cli/README.md). To work on Baseplate itself, read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT ([LICENSE](LICENSE)). The game template, `cli/template/`, is MIT No Attribution, so a game made with Baseplate is entirely yours, with no notice to keep.

---
title: Getting started
description: Create a game, install its tools, and run its check.
---

## What you need

- [mise](https://mise.jdx.dev/getting-started.html), which installs every tool the game pins: Node, pnpm, Rojo, Lune, the offline engine and renderers, and the compiler (Sloptor) or the Luau tools (Wally, StyLua, Selene, luau-lsp).
- Node and pnpm, to run `pnpm create`. Without them, let mise bring them for that one command: `mise x node@24 pnpm@12 -- pnpm create baseplate my-game`.
- git.
- Roblox Studio, to play the game and edit the world. Checks and tests don't need it.

Games work on Windows, macOS and Linux, and in WSL. ree, ror and rbx-merge, which run the tests, render 3D and diff and merge the world as text, ship builds only for linux-x64, macos-arm64 and windows-x64: on an Intel Mac, Windows on ARM or Linux on ARM `mise install` fails with `No lockfile URL found for <tool> on platform <platform> (--locked mode)`, because `mise.lock` is locked and has no download for them, and the tests can't run there. On Windows, install mise with `winget install jdx.mise`, and git with [Git for Windows](https://git-scm.com/download/win), whose shell runs the commit hook; the game's tasks run in any terminal.

## Create a game

```sh
pnpm create baseplate my-game
```

It asks the game's name, when no folder is given (a name like `Coin Rush` becomes the folder `coin-rush`), then the language: [Luau](/luau/) or TypeScript (roblox-ts). Then it asks the project's shape: one place or several, and whether the map lives in files in git or stays in Studio. Then it shows the recommended setup, every library and tool it would add and what else each question offers: take it in one answer, or choose each part (see [add-ons](/add-ons/)). Last, whether to make a git repo. Then it creates the folder, installs the tools and packages, and makes the first commit. To skip the questions, as an agent would:

```sh
pnpm create baseplate my-game --yes
pnpm create baseplate my-game --yes --language typescript
```

See [the CLI](/cli/) for every flag.

## For agents

To create a game for a user, run `pnpm create baseplate <name> --json`. It asks nothing, installs everything, makes the first commit, and prints one JSON result with the folder and the next steps. Then work inside that folder and read its `AGENTS.md` first: it explains the project, and `mise run check` is the check, which its hooks run when the agent stops.

## Then

```sh
cd my-game
mise run check   # everything should pass
mise run dev     # serve the code to your place in Studio, through the Rojo plugin (and compile on save, in TypeScript)
```

Open the folder with your coding agent. Its `AGENTS.md` tells the agent how the project works, and the agent's hooks run the check for it.

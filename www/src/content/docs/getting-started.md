---
title: Getting started
description: Create a game, install its tools, and run its check.
---

## What you need

- [mise](https://mise.jdx.dev/getting-started.html), which installs every tool the game pins: Node, pnpm, Rojo, Lune, the offline engine and renderers, and the compiler (Sloptor) or the Luau tools (Wally, StyLua, Selene, luau-lsp). Without it, `create-baseplate` offers to install it when it asks its questions (`curl https://mise.run | sh`, or `winget install jdx.mise` on Windows). Say no, or create the game without a terminal, and the game is created uninstalled: `create-baseplate setup` finishes it later.
- Node and pnpm, to run `pnpm create`. Without them, let mise bring them for that one command: `mise x node@24 pnpm@12 -- pnpm create baseplate my-game`.
- git, with your name and email set (`git config --global user.name` and `user.email`): without them the game is created but not committed, and the next steps say how.
- Roblox Studio, to play the game and edit the world. Checks and tests don't need it.

Games run on Linux on x64 (and in WSL), macOS on Apple silicon, and Windows on x64. Those are the platforms ree, ror and rbx-merge, which run the tests, render 3D and diff and merge the world as text, ship builds for, so `create-baseplate` refuses to make a game anywhere else (an Intel Mac, Linux or Windows on ARM); `create-baseplate adopt` works everywhere. On Windows, install mise with `winget install jdx.mise`, and git with [Git for Windows](https://git-scm.com/download/win), whose shell runs the commit hook; the game's tasks run in any terminal.

## Create a game

```sh
pnpm create baseplate my-game
```

When no folder is given, it asks first whether to create the game in the folder you are in, if that is empty (or only a fresh clone), and names the game after it. Otherwise it asks what the game is called (a name like `Coin Rush` becomes the folder `coin-rush`; an answer with a path in it, like `games/Coin Rush`, is the folder, named by its last part). If the folder already has files in it, it offers a new folder inside it, or another name: a game starts in an empty folder, since its first commit holds every file in it. Then it asks the language: [Luau](/luau/) or TypeScript (roblox-ts). Then whether to start from a starter game or an empty project (see [the CLI](/cli/#an-empty-project): it has the agent kit and none of the starter's libraries, and asks nothing more about the stack). For a starter it asks whether the game has one place or several. The map lives in files, so an agent can build and playtest the real place, and the code is in Rojo's standard folders; `--managed partial` keeps the map in Studio instead, and the prompt doesn't ask. Then it shows the recommended setup, every library and tool it would add and what else each question offers: take it in one answer, or choose each part (see [add-ons](/add-ons/)). Last, whether to make a git repo. Then it creates the folder, installs the tools and packages, and makes the first commit. Without a terminal, as in an agent's shell or CI, it prints one line per step instead of a spinner. To skip the questions, as an agent would:

```sh
pnpm create baseplate my-game --yes
pnpm create baseplate my-game --yes --language typescript
pnpm create baseplate my-game --yes --start empty
```

See [the CLI](/cli/) for every flag.

If the tools weren't installed (mise was missing, the install failed, or you passed `--no-install`), or you cloned a game someone else made, one command finishes the setup:

```sh
cd my-game
npx create-baseplate setup
```

## For agents

To create a game for a user, run `pnpm create baseplate <name> --json`. It asks nothing, installs everything, makes the first commit, and prints one JSON result with the folder and the next steps. Then work inside that folder and read its `AGENTS.md` first: it explains the project, and `mise run check` is the check, which its hooks run when the agent stops.

## Then

```sh
cd my-game
mise run check   # everything should pass
mise run dev     # open Studio on your game with the code synced in (and compile on save, in TypeScript)
```

Open the folder with your coding agent. Its `AGENTS.md` tells the agent how the project works, and the agent's hooks run the check for it.

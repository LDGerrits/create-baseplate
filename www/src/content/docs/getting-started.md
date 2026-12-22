---
title: Getting started
description: Create a game, open it with your agent, and start building.
---

## What you need

- **Node 22.12 or later, and git.** Set git's name and email (`git config --global user.name` and `user.email`) so the first commit can be made. On Windows, take [Git for Windows](https://git-scm.com/download/win): Claude Code runs its hooks in its Git Bash.
- **[mise](https://mise.jdx.dev/getting-started.html)**, which installs every other tool. If you don't have it, the CLI offers to install it.
- **Roblox Studio**, to edit the map and play the game as Roblox runs it. The checks and tests don't need it. In WSL, the tools find the one on Windows.

This works on Windows and Linux on x64, WSL included, and on macOS on Apple silicon. In WSL, create the game in WSL's own folders, such as `~/games`: under `/mnt/c` each task takes several times as long.

## Create a game

```sh
npm create baseplate
```

It asks a few questions:

- **The game's name**, which also names its folder.
- **Luau or TypeScript.** Luau is the default, with the tools Luau developers use: Wally, StyLua, Selene and luau-lsp. TypeScript uses [roblox-ts](https://roblox-ts.com). Both get the same check, hooks, tests and skills. A game can't switch later.
- **A starter game or an empty project.** The starter is a small working game with libraries, tests and UI ([the starter](/starter/)). The empty project has only the agent setup, for when you want to choose everything yourself.
- **One place or several.**
- **Which coding agents you use**, and whether to make a git repository.

Then it installs the tools and makes the first commit. To skip the questions, run `npx create-baseplate my-game --yes`; [the CLI](/cli/) lists every flag.

Already have a game? Run the same command in its folder: see [Add it to your game](/adopt/).

## Start building

```sh
cd my-game
mise run play --window     # play it here, without opening Studio
mise run dev               # open Studio on it, with the code synced in
```

In an empty project, `mise run dev` only serves the code: open your place in Studio and press **Connect** in the Rojo plugin.

Then open the folder with your coding agent and ask for a feature. Its `AGENTS.md` tells it how the project works, and the hooks run the check for it.

If the install didn't finish, or you cloned a game someone else made, `npx create-baseplate setup` in its folder finishes it.

## For agents

To create a game for a user, run `npx create-baseplate <name> --json`. It asks nothing and prints one JSON result with the folder and the next steps. Then read the game's `AGENTS.md`.

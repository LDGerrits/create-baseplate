---
title: Troubleshooting
description: What to do when something doesn't work.
---

## Start with doctor

```sh
mise run doctor            # in a game: this machine, and the game's tools, packages, hooks, keys and Studio
npx create-baseplate doctor  # anywhere else: this machine
```

Each problem comes with the command that fixes it.

## Creating a game

- **npm ignores the flags.** `npm create` takes them as its own. Run it as `npx create-baseplate my-game --yes`.
- **It was stopped, or a download failed.** `npx create-baseplate setup` in its folder finishes it.
- **"git doesn't know your name and email".** The next steps it prints set them and make the commit.
- **The first commit failed.** The game is created but not committed, because its check failed. Fix what it printed, then commit.
- **"The game's own would replace README.md …".** A game starts in an empty folder or a fresh clone, and replaces its `README.md`, `.gitignore` and `.gitattributes`, so git must have those as they are. Commit them first, or move them out.
- **"The game is inside the git repo at …".** A folder above it is a git repository, so the game is part of that one and makes no commit of its own. To give it a repo of its own, create it somewhere else.

## Tools and packages

- **A command isn't found, such as `forge`.** Run it as `mise x -- forge …`, or turn on mise's activation in your shell.
- **"… is not in the lockfile".** Run `mise lock`, and commit `mise.lock`.
- **pnpm refuses a version.** It only installs versions at least two weeks old. Pick an older one.

## Pictures and Studio

- **Pictures have no text.** Text is drawn with Studio's fonts. Install Studio, or on macOS and Linux set `R_INTERFACE_ROBLOX_CONTENT` to its `content` folder.
- **Your own images and meshes are missing.** Set `ROBLOX_ASSET_DELIVERY_API_KEY` ([Keys](/keys/)).
- **"No native GPU or software WGPU adapter is available".** On Linux without a GPU, install Mesa: `sudo apt-get install mesa-vulkan-drivers`.
- **`mise run dev` asks for a place.** A game with several places needs one named: `mise run dev lobby`.

## Windows and WSL

On Windows, install mise with `winget install jdx.mise` and git with [Git for Windows](https://git-scm.com/download/win). Claude Code runs the hooks in the Git Bash that Git for Windows brings; without it they fail, its guard blocks the agent's commands and edits, and `mise run doctor` warns. In WSL, the game runs in WSL and Studio on Windows; the tools find Studio by themselves. Keep the game in WSL's own folders, such as `~/games`: under `/mnt/c` each task and hook takes several times as long.
